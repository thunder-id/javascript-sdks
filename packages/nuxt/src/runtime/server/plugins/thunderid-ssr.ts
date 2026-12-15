// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {CategorizedStorage, SessionCookie, VendorConstants, getSessionStorage, getStorageScope} from '@thunderid/node';
import type {FlowMetadataResponse, StorageConfig, UsersMeMetaResponse} from '@thunderid/node';
import {getRequestURL, type H3Event} from 'h3';
import {defineNitroPlugin} from 'nitropack/runtime';
import NuxtAPIRoutes from '../../constants/NuxtAPIRoutes';
import type {ThunderIDAuthState, ThunderIDNuxtConfig, ThunderIDSSRData} from '../../types';
import {createLogger} from '../../utils/log';
import ThunderIDNuxtClient from '../ThunderIDNuxtClient';
import loadFlowMeta from '../utils/loadFlowMeta';
import {fromNitroStorageConfig} from '../utils/nitroStorage';
import {verifyAndRehydrateSession} from '../utils/serverSession';
import {getSessionCookieOptions} from '../utils/session';
import {setServerStorage} from '../utils/serverStorage';
import {useRuntimeConfig} from '#imports';

const log: ReturnType<typeof createLogger> = createLogger('thunderid-ssr');

/**
 * Build the OAuth redirect_uri from the incoming request origin.
 * Honors X-Forwarded-* headers so it works correctly behind a reverse proxy.
 */
function resolveCallbackUrl(event: H3Event): string {
  const url: URL = getRequestURL(event, {xForwardedHost: true, xForwardedProto: true});
  return `${url.origin}${NuxtAPIRoutes.CALLBACK}`;
}

/**
 * Resolve the after sign-out URL against the incoming request origin. It becomes the end-session
 * request's post_logout_redirect_uri, which the server matches exactly against the registered URIs,
 * so a path such as the default '/' is sent as an absolute URL. An absolute URL is kept as is.
 */
function resolveAfterSignOutUrl(event: H3Event, afterSignOutUrl: string | undefined): string {
  const url: URL = getRequestURL(event, {xForwardedHost: true, xForwardedProto: true});
  return new URL(afterSignOutUrl || '/', url.origin).href;
}

/**
 * Nitro server plugin — the Nuxt equivalent of `ThunderIDServerProvider` in the
 * Next.js SDK.
 *
 * On every page request it:
 * 1. Initialises the singleton {@link ThunderIDNuxtClient} once (idempotent).
 * 2. Verifies the JWT session cookie → resolves `isSignedIn`.
 * 3. When signed in, detects org context from the ID token (`user_org`) and
 *    switches `resolvedBaseUrl` to `${baseUrl}/o` when the user is acting
 *    within an organisation.
 * 4. In parallel (gated by `preferences`):
 *    - Fetches user + user profile  (`preferences.user.fetchUserProfile !== false`)
 * 5. Writes the full {@link ThunderIDSSRData} to `event.context[vendor].ssr`
 *    (default vendor: `'thunderid'`) so the Nuxt plugin can seed `useState`
 *    keys for zero-cost hydration.
 *
 * Each fetch is individually wrapped in try/catch so a broken profile
 * call never crashes SSR — the client layer can recover via the existing
 * `/api/auth/*` routes.
 */
export default defineNitroPlugin((nitro: {hooks: {hook: Function}}) => {
  nitro.hooks.hook('request', async (event: H3Event) => {
    // ── 1. Initialise singleton (once per process) ─────────────────────────
    const client: ThunderIDNuxtClient = ThunderIDNuxtClient.getInstance();
    if (!client.isInitialized) {
      const config: ReturnType<typeof useRuntimeConfig> = useRuntimeConfig(event);
      const publicConfig: ThunderIDNuxtConfig = config.public.thunderid as ThunderIDNuxtConfig;
      const privateConfig: typeof config.thunderid = config.thunderid;

      if (!publicConfig?.baseUrl) {
        log.error('Missing required config: baseUrl. Set NUXT_PUBLIC_THUNDERID_BASE_URL.');
        return;
      }

      // clientId (redirect flow) and applicationId (native flow) are mutually exclusive —
      // exactly one is required depending on which flow this app uses.
      if (!publicConfig?.clientId && !publicConfig?.applicationId) {
        log.error(
          'Missing required config: clientId or applicationId. ' +
            'Set NUXT_PUBLIC_THUNDERID_CLIENT_ID for the redirect flow, or ' +
            'NUXT_PUBLIC_THUNDERID_APPLICATION_ID for the native flow.',
        );
        return;
      }

      // Enforce session secret strictness at server runtime (not at build time).
      // In production the cookie must be encrypted with a real secret; in dev we
      // allow a warning + fallback so local development is frictionless.
      // The same order the cookie code uses: the module's `sessionSecret`, then the environment variable.
      const sessionSecret: string | undefined = privateConfig?.sessionSecret || process.env.THUNDERID_SESSION_SECRET;
      if (!SessionCookie.isUsableSecret(sessionSecret)) {
        if (process.env.NODE_ENV === 'production') {
          log.error(
            'THUNDERID_SESSION_SECRET is required in production, and must be at least 32 bytes. ' +
              'Set it to a secure random value. Refusing to initialize ThunderID client.',
          );
          return;
        }
        log.warn(
          'THUNDERID_SESSION_SECRET is not set. Using an insecure default for development only. ' +
            'Set THUNDERID_SESSION_SECRET before deploying.',
        );
      }

      // With `thunderid.storage`, sessions and sign-ins in progress are kept in those Nitro storage mounts, so
      // every instance of the application that shares them shares the sessions.
      const storage: StorageConfig | undefined = fromNitroStorageConfig(privateConfig?.storage);
      const clientStorage: CategorizedStorage | undefined = storage
        ? new CategorizedStorage(storage, {
            scope: getStorageScope(client.getInstanceId(), publicConfig.clientId, publicConfig.applicationId),
            sessionTtlSeconds: getSessionCookieOptions().maxAge,
            vendor: publicConfig.vendor,
          })
        : undefined;

      setServerStorage(
        getSessionStorage(storage),
        storage
          ? getStorageScope(client.getInstanceId(), publicConfig.clientId, publicConfig.applicationId)
          : undefined,
        publicConfig.vendor,
      );

      try {
        await client.initialize(
          {
            afterSignInUrl: resolveCallbackUrl(event),
            applicationId: publicConfig.applicationId,
            afterSignOutUrl: resolveAfterSignOutUrl(event, publicConfig.afterSignOutUrl),
            baseUrl: publicConfig.baseUrl,
            clientId: publicConfig.clientId,
            clientSecret: privateConfig?.clientSecret || undefined,
            flowSecret: privateConfig?.flowSecret || undefined,
            endpoints: publicConfig.endpoints,
            platform: publicConfig.platform,
            scopes: publicConfig.scopes || ['openid', 'profile'],
            tokenRequest: publicConfig.tokenRequest,
            vendor: publicConfig.vendor,
          },
          clientStorage,
        );
      } catch (err) {
        log.error('Failed to initialize ThunderID client:', err);
        return;
      }
    }

    // Skip SSR data resolution for API routes and Nuxt internals.
    const url: string = event.path || '';
    if (url.startsWith('/api/') || url.startsWith('/_nuxt/') || url.startsWith('/__nuxt_')) {
      return;
    }

    // ── 2. Verify session cookie + rehydrate legacy store ─────────────────
    const config: ReturnType<typeof useRuntimeConfig> = useRuntimeConfig(event);
    const publicConfig: ThunderIDNuxtConfig = config.public.thunderid as ThunderIDNuxtConfig;
    const prefs: ThunderIDNuxtConfig['preferences'] | undefined = publicConfig?.preferences;
    const sessionSecret: string | undefined = config.thunderid?.sessionSecret || process.env.THUNDERID_SESSION_SECRET;
    // Vendor namespace for `event.context[vendor]` — must match the key the
    // Nuxt plugin (`runtime/plugins/thunderid.ts`) reads from.
    const vendor: string = publicConfig?.vendor ?? VendorConstants.VENDOR_PREFIX;

    // Flow metadata (design config + i18n bundle) doesn't depend on sign-in state, so it's
    // fetched unconditionally and seeded via `useState` — same as `ThunderIDServerProvider` in
    // `@thunderid/nextjs` — so `FlowMetaProvider` can skip its own initial client-side fetch.
    let flowMeta: FlowMetadataResponse | null = null;
    // A server with no flow metadata endpoint yields `null` (see `loadFlowMeta`); only real failures land here.
    try {
      flowMeta = await loadFlowMeta(publicConfig);
    } catch (err) {
      log.warn('Failed to fetch flow metadata:', err instanceof Error ? err.message : String(err));
    }

    const session: Awaited<ReturnType<typeof verifyAndRehydrateSession>> = await verifyAndRehydrateSession(
      event,
      sessionSecret,
    );
    if (!session) {
      const eventContext: Record<string, unknown> = event.context;
      eventContext[vendor] = {flowMeta, isSignedIn: false, session: null};
      return;
    }

    // ── 3. Resolve org-scoped base URL ─────────────────────────────────────
    const baseUrl: string = publicConfig?.baseUrl ?? '';
    let resolvedBaseUrl: string = baseUrl;

    try {
      if (session.organizationId) {
        // organizationId already stored in the session cookie
        resolvedBaseUrl = `${baseUrl}/o`;
      } else {
        // Fall back to inspecting the ID token's `user_org` claim
        const idToken: Awaited<ReturnType<ThunderIDNuxtClient['getDecodedIdToken']>> = await client.getDecodedIdToken(
          session.sessionId,
        );
        if (idToken?.user_org) {
          resolvedBaseUrl = `${baseUrl}/o`;
        }
      }
    } catch {
      // Continue with the default base URL — the client can refetch later
    }

    // ── 4. Parallel SSR data fetches (gated by preferences) ───────────────
    const shouldFetchProfile: boolean = prefs?.user?.fetchUserProfile !== false;

    const [userResult, userProfileResult, userMetaResult] = await Promise.allSettled([
      // Always fetch the basic user object (needed for ThunderIDAuthState.user)
      client.getUser(session.sessionId),

      // User profile (flattened)
      shouldFetchProfile ? client.getUserProfile(session.sessionId) : Promise.resolve(null),

      // User schema metadata and self-service flow handles from /users/me/meta
      shouldFetchProfile ? client.getUserMeta(session.sessionId) : Promise.resolve(null),
    ]);

    if (userResult.status === 'rejected') {
      log.debug('Failed to fetch user:', userResult.reason);
    }
    if (userProfileResult.status === 'rejected') {
      log.warn('Failed to fetch user profile:', userProfileResult.reason);
    }
    if (userMetaResult.status === 'rejected') {
      log.warn('Failed to fetch user schema:', userMetaResult.reason);
    }
    const userMeta: UsersMeMetaResponse | null = userMetaResult.status === 'fulfilled' ? userMetaResult.value : null;

    // The organization unit the session was issued for, read from the ID token claims, for display.
    let organizationUnit: ThunderIDSSRData['organizationUnit'] = null;

    try {
      organizationUnit = await client.getCurrentOrganizationUnit(session.sessionId);
    } catch {
      organizationUnit = null;
    }

    // ── 5. Write to event context ──────────────────────────────────────────
    const ssrData: ThunderIDSSRData = {
      isSignedIn: true,
      organizationUnit,
      resolvedBaseUrl,
      session,
      user: userResult.status === 'fulfilled' ? userResult.value : null,
      userProfile: userProfileResult.status === 'fulfilled' ? userProfileResult.value : null,
      selfFlows: userMeta?.flows ?? null,
      userSchema: userMeta?.schema ?? null,
    };

    const eventContext: Record<string, unknown> = event.context;
    eventContext[vendor] = {flowMeta, isSignedIn: true, session, ssr: ssrData};

    // Keep legacy __thunderidAuth in place so the existing Nuxt plugin
    // (Step 3) can be updated independently without a runtime gap.
    const authState: ThunderIDAuthState = {
      isLoading: false,
      isSignedIn: true,
      user: ssrData.user,
    };
    eventContext.__thunderidAuth = authState;
  });
});
