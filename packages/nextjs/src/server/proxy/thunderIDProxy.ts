// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {CookieChunking, LogoutRecordStore} from '@thunderid/node';
import type {ServerSessionOptions} from '@thunderid/node';
import {NextRequest, NextResponse} from 'next/server';
import {REFRESH_BUFFER_SECONDS} from '../../constants/sessionConstants';
import {ThunderIDNextConfig} from '../../models/config';
import {
  ChunkedCookieOptions,
  ChunkedCookieWriter,
  CookieDeletion,
  deleteChunkedCookie,
  getChunkedCookie,
  setChunkedCookie,
} from '../../utils/chunkedCookie';
import decorateConfigWithNextEnv from '../../utils/decorateConfigWithNextEnv';
import handleRefreshToken from '../../utils/handleRefreshToken';
import {setLogoutRecordStore} from '../../utils/loggedOutSessions';
import {getServerSessionOptions, setServerStorage} from '../../utils/serverStorage';
import SessionManager, {SessionTokenPayload} from '../../utils/SessionManager';
import {getSessionFromRequest, getSessionIdFromRequest} from '../../utils/sessionUtils';

export type ThunderIDProxyOptions = Partial<ThunderIDNextConfig> & {
  /**
   * Where sessions ended by back-channel logout are recorded. Give the same store to
   * `backchannelLogout()`. Needed when more than one instance of the application runs, or when
   * this proxy runs on the Edge runtime, which shares no memory with the route handler. Defaults
   * to the memory of this process.
   */
  backchannelLogout?: {store?: LogoutRecordStore};
};

export interface ThunderIDProxyContext {
  /** Get the session payload from JWT session if available */
  getSession: () => Promise<SessionTokenPayload | undefined>;
  /** Get the session ID from the current request */
  getSessionId: () => string | undefined;
  /** Check if the current request has a valid ThunderID session */
  isSignedIn: () => boolean;
  /**
   * Protect a route by redirecting unauthenticated users.
   * Redirect URL fallback order:
   * 1. options.redirect
   * 2. resolvedOptions.signInUrl
   * 3. resolvedOptions.defaultRedirect
   * 4. referer (if from same origin)
   * If none are available, falls back to '/'.
   *
   * The identity provider's callback (a request with `code` and `state` and a temporary sign-in
   * cookie) is let through only on the path of `afterSignInUrl`, or `/` when it is unset. When the
   * callback lands on a protected route, give the proxy the same `afterSignInUrl` as the provider,
   * through its options or `NEXT_PUBLIC_THUNDERID_AFTER_SIGN_IN_URL`.
   */
  protectRoute: (routeOptions?: {redirect?: string}) => Promise<NextResponse | void>;
}

const withoutTrailingSlash = (pathname: string): string => pathname.replace(/\/+$/, '') || '/';

/**
 * Whether `url` is the path the identity provider redirects back to after sign-in: the path of
 * `afterSignInUrl`, or the app's root when it is unset, which is the redirect URI the client derives
 * from the request's origin in that case.
 *
 * @param url - The request URL.
 * @param afterSignInUrl - The configured `afterSignInUrl`, absolute or relative to the request.
 * @returns `true` when the request path is the callback path.
 */
export const isOAuthCallbackPath = (url: URL, afterSignInUrl?: string): boolean => {
  let callbackPath = '/';

  if (afterSignInUrl) {
    try {
      callbackPath = new URL(afterSignInUrl, url).pathname;
    } catch {
      return false;
    }
  }

  return withoutTrailingSlash(url.pathname) === withoutTrailingSlash(callbackPath);
};

type ThunderIDProxyHandler = (
  thunderid: ThunderIDProxyContext,
  req: NextRequest,
) => Promise<NextResponse | void> | NextResponse | void;

/**
 * Splits a raw Cookie header string into its `{name, part}` entries, where
 * `part` is the original `name=value` text (trimmed, never empty).
 */
const parseCookieHeaderParts = (cookieHeader: string): {name: string; part: string}[] =>
  cookieHeader
    .split(';')
    .map((p: string) => p.trim())
    .filter(Boolean)
    .map((part: string) => {
      const eqIdx: number = part.indexOf('=');
      const name: string = eqIdx === -1 ? part : part.slice(0, eqIdx).trim();
      return {name, part};
    });

/**
 * Removes a cookie from a raw Cookie header string — the unchunked `name`
 * entry and/or any numbered `${name}.0`, `${name}.1`, ... chunk entries.
 */
export const removeChunkedCookieFromHeader = (cookieHeader: string, name: string): string => {
  const entries: {name: string; part: string}[] = parseCookieHeaderParts(cookieHeader);
  const toRemove = new Set<string>(
    CookieChunking.filterChunkNames(
      name,
      entries.map((e) => e.name),
    ),
  );

  return entries
    .filter((e) => !toRemove.has(e.name))
    .map((e) => e.part)
    .join('; ');
};

/**
 * Replaces a cookie's value inside a raw Cookie header string, splitting it
 * across numbered `${name}.0`, `${name}.1`, ... chunk entries once it would
 * exceed the ~4KB per-cookie limit browsers enforce. Any entry the cookie
 * doesn't appear in yet is appended; stale chunk entries a shrunk value no
 * longer needs are dropped.
 */
export const replaceChunkedCookieInHeader = (cookieHeader: string, name: string, value: string): string => {
  const remaining: string[] = parseCookieHeaderParts(removeChunkedCookieFromHeader(cookieHeader, name)).map(
    (e) => e.part,
  );
  const newParts: string[] = Object.entries(CookieChunking.split(name, value)).map(
    ([chunkName, chunkValue]: [string, string]) => `${chunkName}=${chunkValue}`,
  );

  return [...remaining, ...newParts].join('; ');
};

/**
 * Adapts a request/response pair into a {@link ChunkedCookieWriter}: existing
 * chunk names are discovered from the incoming request's cookies (what the
 * browser currently holds), while writes/deletes apply to the response.
 */
const toChunkedCookieWriter = (
  request: NextRequest,
  responseCookies: NextResponse['cookies'],
): ChunkedCookieWriter => ({
  delete: (cookie: CookieDeletion): void => {
    responseCookies.delete(cookie);
  },
  getAll: (): {name: string}[] => request.cookies.getAll(),
  set: (name: string, value: string, options: ChunkedCookieOptions): void => {
    responseCookies.set(name, value, options);
  },
});

/**
 * ThunderID proxy that integrates authentication into your Next.js application.
 * Similar to Clerk's clerkMiddleware pattern.
 *
 * Proactively refreshes the access token when it is within REFRESH_BUFFER_SECONDS of
 * expiry so that Server Components always receive a fresh session. The refresh also
 * recovers expired tokens as long as a refresh token is present.
 *
 * The updated session cookie is written to:
 *   - The response  → browser stores the new cookie for subsequent requests.
 *   - The forwarded request headers → the same-request Server Component render sees
 *     the fresh token immediately without waiting for the next navigation.
 *
 * Token refresh requires baseUrl, clientId, and clientSecret. These are resolved from
 * the options argument first, then from the standard ThunderID environment variables
 * (NEXT_PUBLIC_THUNDERID_BASE_URL, NEXT_PUBLIC_THUNDERID_CLIENT_ID,
 * THUNDERID_CLIENT_SECRET). If none are available the refresh step is skipped silently.
 *
 * @param handler - Optional handler function to customize proxy behavior
 * @param options - Configuration options for the proxy
 * @returns Next.js middleware function
 *
 * @example
 * ```typescript
 * // middleware.ts - Basic usage (config read from env vars automatically)
 * import { thunderIDProxy } from '@thunderid/nextjs/server';
 *
 * export default thunderIDProxy();
 *
 * export const config = {
 *   matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
 * };
 * ```
 *
 * @example
 * ```typescript
 * // With route protection
 * import { thunderIDProxy, createRouteMatcher } from '@thunderid/nextjs/server';
 *
 * const isProtectedRoute = createRouteMatcher(['/dashboard(.*)']);
 *
 * export default thunderIDProxy(async (thunderid, req) => {
 *   if (isProtectedRoute(req)) {
 *     await thunderid.protectRoute();
 *   }
 * });
 * ```
 */
const thunderIDProxy =
  (
    handler?: ThunderIDProxyHandler,
    options?: ThunderIDProxyOptions | ((req: NextRequest) => ThunderIDProxyOptions),
  ): ((request: NextRequest) => Promise<NextResponse>) =>
  async (request: NextRequest): Promise<NextResponse> => {
    const resolvedOptions: ThunderIDProxyOptions = typeof options === 'function' ? options(request) : options || {};

    setLogoutRecordStore(resolvedOptions.backchannelLogout?.store);

    // Resolve full config from passed options + environment variable fallbacks.
    const resolvedConfig: ThunderIDNextConfig = decorateConfigWithNextEnv(resolvedOptions as ThunderIDNextConfig);

    setServerStorage(resolvedConfig.storage, {
      applicationId: resolvedConfig.applicationId,
      clientId: resolvedConfig.clientId,
      vendor: resolvedConfig.vendor,
    });

    // Read once, before the first await, so a request that registers other storage meanwhile cannot change where
    // this request's session is read and refreshed.
    const serverOptions: ServerSessionOptions = getServerSessionOptions();

    // ── OAuth callback detection ──────────────────────────────────────────────
    const url: URL = new URL(request.url);
    const hasCallbackParams: boolean = url.searchParams.has('code') && url.searchParams.has('state');

    // The callback lands on the path of `afterSignInUrl`, so the exemption below applies only there.
    let isValidOAuthCallback = false;
    if (
      hasCallbackParams &&
      !url.searchParams.has('error') &&
      isOAuthCallbackPath(url, resolvedConfig.afterSignInUrl)
    ) {
      const tempSessionToken: string | undefined = request.cookies.get(
        SessionManager.getTempSessionCookieName(),
      )?.value;
      if (tempSessionToken) {
        try {
          await SessionManager.verifyTempSession(tempSessionToken);
          isValidOAuthCallback = true;
        } catch {
          isValidOAuthCallback = false;
        }
      }
    }

    // ── Session resolution ────────────────────────────────────────────────────
    // Step 1: Attempt to get a fully verified (signature + expiry) session.
    const verifiedSession: SessionTokenPayload | undefined = await getSessionFromRequest(request, serverOptions);

    // Step 2: If no verified session exists, verify the raw cookie's signature
    // without enforcing expiry. This allows the proxy to recover from an
    // expired access token as long as the JWT is authentic and a refresh token
    // is present. Skipping the signature check here would let a tampered cookie
    // drive identity-confusion attacks since handleRefreshToken reuses `sub`,
    // `sessionId`, and `organizationId` from the input payload when minting the
    // new session JWT.
    let expiredSession: SessionTokenPayload | undefined;
    if (!verifiedSession) {
      const rawToken: string | undefined = getChunkedCookie(request.cookies, SessionManager.getSessionCookieName());
      if (rawToken) {
        try {
          const decoded: SessionTokenPayload = await SessionManager.verifySessionTokenForRefresh(
            rawToken,
            serverOptions,
          );
          if (decoded.refreshToken) {
            expiredSession = decoded;
          }
        } catch {
          // Forged, tampered, wrong type, or malformed — ignore.
        }
      }
    }

    // ── Token refresh ─────────────────────────────────────────────────────────
    const now: number = Math.floor(Date.now() / 1000);
    const candidateSession: SessionTokenPayload | undefined = verifiedSession ?? expiredSession;

    // Config is required to call the token endpoint.
    const hasRefreshConfig = !!(resolvedConfig.baseUrl && resolvedConfig.clientId && resolvedConfig.clientSecret);

    // Refresh when:
    //   a) Token is verified but within the proactive buffer window, OR
    //   b) Token has already expired but a refresh token is available.
    const needsRefresh: boolean =
      !isValidOAuthCallback &&
      hasRefreshConfig &&
      !!candidateSession?.refreshToken &&
      ((!!verifiedSession && verifiedSession.exp <= now + REFRESH_BUFFER_SECONDS) || !!expiredSession);

    let activeSession: SessionTokenPayload | undefined = verifiedSession;
    let refreshCookieUpdate: {expiry: number; token: string} | undefined;

    if (needsRefresh && candidateSession) {
      try {
        const {newSessionToken, sessionCookieExpiryTime} = await handleRefreshToken(candidateSession, {
          baseUrl: resolvedConfig.baseUrl!,
          clientId: resolvedConfig.clientId!,
          clientSecret: resolvedConfig.clientSecret!,
          serverOptions,
          sessionCookie: resolvedConfig.sessionCookie,
        });
        // Verify the newly minted token so activeSession reflects fresh claims.
        activeSession = await SessionManager.verifySessionToken(newSessionToken, serverOptions);
        refreshCookieUpdate = {expiry: sessionCookieExpiryTime, token: newSessionToken};
      } catch {
        // Refresh failed. With a storage, another instance may have refreshed this session first and
        // rotated the refresh token, so the cookie's session in storage may already be fresh.
        // Otherwise the session is irrecoverable and its cookie is cleared.
        activeSession = serverOptions.storage ? await getSessionFromRequest(request, serverOptions) : undefined;
      }
    }

    // ── Session cleanup detection ─────────────────────────────────────────────
    // Mark stale cookies for deletion when the session is irrecoverable. Skipped
    // during OAuth callbacks where a session cookie may not exist yet.
    const rawSessionCookie: string | undefined = getChunkedCookie(
      request.cookies,
      SessionManager.getSessionCookieName(),
    );

    let shouldClearCookie = false;

    if (!isValidOAuthCallback && rawSessionCookie && !activeSession && !refreshCookieUpdate) {
      // A cookie was present but all resolution paths (verify, decode, refresh)
      // failed — the session is dead and cannot be recovered.
      shouldClearCookie = true;
    }

    const sessionId: string | undefined = activeSession?.sessionId ?? (await getSessionIdFromRequest(request));
    const isAuthenticated = !!activeSession;

    // ── Proxy context ─────────────────────────────────────────────────────────
    const thunderid: ThunderIDProxyContext = {
      getSession: async (): Promise<SessionTokenPayload | undefined> => activeSession,
      getSessionId: (): string | undefined => sessionId,
      isSignedIn: (): boolean => isAuthenticated,
      protectRoute: async (routeOptions?: {redirect?: string}): Promise<NextResponse | void> => {
        // Skip during a valid OAuth callback to avoid redirecting before the
        // callback action has had a chance to complete.
        if (isValidOAuthCallback) {
          return undefined;
        }

        if (!isAuthenticated) {
          const referer: string | null = request.headers.get('referer');
          let fallbackRedirect = '/';

          if (referer) {
            try {
              const refererUrl: URL = new URL(referer);
              const requestUrl: URL = new URL(request.url);
              if (refererUrl.origin === requestUrl.origin) {
                fallbackRedirect = refererUrl.pathname + refererUrl.search;
              }
            } catch {
              // Invalid referer — ignore.
            }
          }

          const redirectUrl: string = routeOptions?.redirect ?? resolvedConfig.signInUrl! ?? fallbackRedirect;

          return NextResponse.redirect(new URL(redirectUrl, request.url));
        }

        return undefined;
      },
    };

    // ── Handler ───────────────────────────────────────────────────────────────
    const handlerResponse: NextResponse | void = handler ? await handler(thunderid, request) : undefined;

    // ── Build final response ──────────────────────────────────────────────────
    if (shouldClearCookie) {
      const cookieName: string = SessionManager.getSessionCookieName();

      if (handlerResponse) {
        // Handler returned a response (e.g. a redirect from protectRoute).
        // Attach the deletion so the browser discards the stale cookie (and
        // every chunk of it).
        deleteChunkedCookie(
          toChunkedCookieWriter(request, handlerResponse.cookies),
          cookieName,
          SessionManager.getSessionCookieOptions(0),
        );
        return handlerResponse;
      }

      // Pass-through: strip the dead cookie from the forwarded request headers
      // so the same-request Server Component render sees no session at all.
      const requestHeaders: Headers = new Headers(request.headers);
      requestHeaders.set('cookie', removeChunkedCookieFromHeader(request.headers.get('cookie') ?? '', cookieName));
      const cleanResponse: NextResponse = NextResponse.next({request: {headers: requestHeaders}});
      deleteChunkedCookie(
        toChunkedCookieWriter(request, cleanResponse.cookies),
        cookieName,
        SessionManager.getSessionCookieOptions(0),
      );
      return cleanResponse;
    }

    if (!refreshCookieUpdate) {
      return handlerResponse ?? NextResponse.next();
    }

    // A token refresh occurred — the new session cookie must be applied to:
    //   1. The HTTP response so the browser stores the updated cookie.
    //   2. The forwarded request headers so the same-request Server Component
    //      render reads the fresh session token instead of the expired one.
    const cookieName: string = SessionManager.getSessionCookieName();
    const cookieOptions: ReturnType<typeof SessionManager.getSessionCookieOptions> =
      SessionManager.getSessionCookieOptions(refreshCookieUpdate.expiry);

    if (handlerResponse) {
      // Handler returned a response (e.g. a redirect from protectRoute).
      // Attach the refresh cookie so the browser receives it even on redirects.
      setChunkedCookie(
        toChunkedCookieWriter(request, handlerResponse.cookies),
        cookieName,
        refreshCookieUpdate.token,
        cookieOptions,
      );
      return handlerResponse;
    }

    // Default pass-through: update both the response cookie and the request
    // Cookie header so the downstream Server Component render is not stale.
    const requestHeaders: Headers = new Headers(request.headers);
    const updatedCookieHeader: string = replaceChunkedCookieInHeader(
      request.headers.get('cookie') ?? '',
      cookieName,
      refreshCookieUpdate.token,
    );
    requestHeaders.set('cookie', updatedCookieHeader);

    const response: NextResponse = NextResponse.next({request: {headers: requestHeaders}});
    setChunkedCookie(
      toChunkedCookieWriter(request, response.cookies),
      cookieName,
      refreshCookieUpdate.token,
      cookieOptions,
    );
    return response;
  };

export default thunderIDProxy;
