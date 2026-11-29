// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {Storage, Stores, getStorageKey, getStorageScope} from '@thunderid/javascript';
import SessionCookie, {SessionCookieError} from './SessionCookie';

/**
 * Where a session cookie's contents are kept.
 */
export interface ServerSessionOptions {
  /** The storage that holds sessions. Without one, the session lives in the cookie itself. */
  storage?: Storage;
  /** The client's storage scope (see `getStorageScope`). Defaults to instance `0`. */
  scope?: string;
  /** The vendor the SDK runs under, which namespaces the keys. */
  vendor?: string;
}

/**
 * The session record a reference cookie points at: the client's own session data (`ThunderIDNodeClient` keeps the
 * token response there), with the claims only the cookie had kept under `claims`.
 */
interface SessionRecord extends Record<string, unknown> {
  access_token?: string;
  claims?: Record<string, unknown> & {exp?: number; iat?: number; sessionId?: string};
  created_at?: number;
  expires_in?: string;
  id_token?: string;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
}

// Session claims that are the tokens themselves, and the fields of the session record that hold them.
const TOKEN_FIELDS: Record<string, keyof SessionRecord> = {
  accessToken: 'access_token',
  idToken: 'id_token',
  refreshToken: 'refresh_token',
  scopes: 'scope',
};

/**
 * The claims of a cookie that only points at a session held in a `Storage`.
 */
interface SessionReferenceClaims {
  exp: number;
  iat: number;
  sessionId: string;
  type: typeof ServerSessionCookie.REFERENCE_TYPE;
}

/**
 * Seals a session either into the session cookie itself, or into a `Storage` with only a reference to it in
 * the cookie. Used by the SDKs whose session lives in a cookie (Next.js, Nuxt), so a `storage` keeps the tokens
 * off the browser entirely, lets several instances share sessions, and lets the server end a session by
 * deleting it.
 *
 * In storage, the session is the client's own session record (`<vendor>:<instance>:<client id>:session:<id>`),
 * so there is one record per session: the tokens go in its token fields, which the client reads too, and the
 * other claims under `claims`. Removing the record, as sign-out and back-channel logout do, ends the session for
 * every cookie that refers to it. The reference is still sealed with the session secret, so it cannot be forged
 * or tampered with. It expires with the session; the claims keep their own `exp`, so callers see the same claims,
 * with the same expiry, whichever way the session is kept.
 */
class ServerSessionCookie {
  /** The `type` claim of a cookie that refers to a session in a store. */
  public static readonly REFERENCE_TYPE: 'session-ref' = 'session-ref' as const;

  /**
   * The key a session is kept under: the client's own session record, `<vendor>:<instance>:<client id>:session:<id>`.
   */
  public static key(sessionId: string, options: Pick<ServerSessionOptions, 'scope' | 'vendor'> = {}): string {
    return getStorageKey(options.vendor, options.scope ?? getStorageScope(0), Stores.SessionData, sessionId);
  }

  /**
   * Seals the session claims.
   *
   * @param claims - The session claims. Must carry `sessionId` when a storage is given.
   * @param secret - The session secret.
   * @param expiresAt - When the claims expire, in seconds since the epoch.
   * @param sessionTtlSeconds - How long the session lasts: the session cookie's max age.
   * @param options - The storage to keep the session in, if any; when the access token expires, in seconds since
   * the epoch, when that is not `expiresAt`; and `existing`, for a token refresh, which updates a session but must
   * not bring back one that sign-out or back-channel logout ended while the refresh was in flight.
   * @returns The session cookie's value.
   */
  public static async seal(
    claims: Record<string, unknown> & {sessionId?: string},
    secret: string,
    expiresAt: number,
    sessionTtlSeconds: number,
    options: ServerSessionOptions & {accessTokenExpiresAt?: number; existing?: boolean} = {},
  ): Promise<string> {
    if (!options.storage) {
      return SessionCookie.seal(claims, secret, expiresAt);
    }
    if (typeof claims.sessionId !== 'string' || !claims.sessionId) {
      throw new TypeError('A session kept in storage needs a `sessionId`.');
    }

    const now: number = Math.floor(Date.now() / 1000);
    const key: string = ServerSessionCookie.key(claims.sessionId, options);
    const stored: string | undefined = await ServerSessionCookie.read(options.storage, key);

    if (options.existing && !stored) {
      throw new SessionCookieError('expired', 'The session ended while it was being updated.');
    }

    // Written over what the client already keeps for the session, so its other fields stay.
    let record: SessionRecord;

    try {
      record = ServerSessionCookie.parse(stored) ?? {};
    } catch {
      // An unreadable record is replaced.
      record = {};
    }
    const otherClaims: Record<string, unknown> = {};

    Object.entries(claims).forEach(([name, value]: [string, unknown]): void => {
      const field: keyof SessionRecord | undefined = TOKEN_FIELDS[name];

      if (!field) {
        otherClaims[name] = value;
      } else if (value !== undefined && value !== '') {
        record[field] = value;
      }
    });

    record.created_at = now * 1000;
    record.expires_in = String(Math.max(0, Math.floor(options.accessTokenExpiresAt ?? expiresAt) - now));
    record.token_type ??= 'Bearer';
    record.claims = {...otherClaims, exp: Math.floor(expiresAt), iat: now};

    await options.storage.setData(key, JSON.stringify(record), sessionTtlSeconds);

    return SessionCookie.seal(
      {sessionId: claims.sessionId, type: ServerSessionCookie.REFERENCE_TYPE},
      secret,
      now + sessionTtlSeconds,
    );
  }

  /**
   * Reads the session claims from a session cookie, from the store when the cookie refers to one.
   * A cookie that carries its claims itself is still read, so turning a store on does not end the
   * sessions that began before it.
   *
   * @param options - `ignoreExpiry` reads claims whose `exp` has passed, which a token refresh needs. The
   * session itself must not have ended.
   * @throws {SessionCookieError} When the cookie cannot be read, has expired, or its session is no longer
   * in the store.
   */
  public static async unseal<T extends object = Record<string, unknown>>(
    token: string,
    secret: string,
    options: ServerSessionOptions & {ignoreExpiry?: boolean} = {},
  ): Promise<T & {exp: number; iat: number}> {
    const claims: Record<string, unknown> & {exp: number; iat: number} = await SessionCookie.unseal(token, secret, {
      ignoreExpiry: true,
    });

    if (claims['type'] !== ServerSessionCookie.REFERENCE_TYPE) {
      ServerSessionCookie.assertNotExpired(claims.exp, options.ignoreExpiry);

      return claims as T & {exp: number; iat: number};
    }

    const reference: SessionReferenceClaims = claims as unknown as SessionReferenceClaims;

    // The reference expires with the session, which a refresh cannot extend.
    ServerSessionCookie.assertNotExpired(reference.exp, false);

    if (!options.storage) {
      throw new SessionCookieError(
        'unsupported',
        'The session cookie refers to a session kept in storage, but no `storage` is configured.',
      );
    }

    const record: SessionRecord | undefined = ServerSessionCookie.parse(
      await ServerSessionCookie.read(options.storage, ServerSessionCookie.key(reference.sessionId, options)),
    );

    // Sign-out and back-channel logout remove the record, and the client clears its tokens when a session ends.
    if (!record?.access_token) {
      throw new SessionCookieError('expired', 'The session is no longer in storage.');
    }
    if (record.claims?.sessionId !== reference.sessionId || typeof record.claims.exp !== 'number') {
      throw new SessionCookieError('malformed', 'The session in storage does not match the cookie.');
    }

    ServerSessionCookie.assertNotExpired(record.claims.exp, options.ignoreExpiry);

    const session: Record<string, unknown> = {...record.claims};

    Object.entries(TOKEN_FIELDS).forEach(([name, field]: [string, keyof SessionRecord]): void => {
      if (record[field] !== undefined) {
        session[name] = record[field];
      }
    });

    return session as T & {exp: number; iat: number};
  }

  /**
   * Ends a session held in storage, so every cookie that refers to it stops working at once.
   * Does nothing without a storage.
   */
  public static async destroy(sessionId: string, options: ServerSessionOptions = {}): Promise<void> {
    if (options.storage && sessionId) {
      await options.storage.removeData(ServerSessionCookie.key(sessionId, options));
    }
  }

  /**
   * Reads the session id a session cookie carries or refers to, without checking its expiry or the store.
   * Lets sign-out find the session to remove from the store.
   */
  public static async peekSessionId(token: string, secret: string): Promise<string | undefined> {
    try {
      const claims: Record<string, unknown> = await SessionCookie.unseal(token, secret, {ignoreExpiry: true});

      return typeof claims['sessionId'] === 'string' ? claims['sessionId'] : undefined;
    } catch {
      return undefined;
    }
  }

  /**
   * Reads a value, or `undefined` when there is none. A storage reports a missing key with `null` or an empty
   * object. A failed read is thrown, so a session is never taken as present, or as ended, by mistake.
   */
  private static async read(storage: Storage, key: string): Promise<string | undefined> {
    const value: string | null | undefined = await storage.getData(key);

    return value && value !== '{}' ? value : undefined;
  }

  private static parse(value: string | undefined): SessionRecord | undefined {
    if (!value) {
      return undefined;
    }

    try {
      return JSON.parse(value) as SessionRecord;
    } catch {
      throw new SessionCookieError('malformed', 'The session in storage cannot be read.');
    }
  }

  private static assertNotExpired(exp: number, ignoreExpiry?: boolean): void {
    if (!ignoreExpiry && exp <= Math.floor(Date.now() / 1000)) {
      throw new SessionCookieError('expired', 'The session cookie has expired.');
    }
  }
}

export default ServerSessionCookie;
