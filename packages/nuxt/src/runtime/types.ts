// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import type {
  AttributeSchema,
  AuthClientConfig,
  SelfFlows,
  CurrentOrganizationUnit,
  FlowMetadataResponse,
  I18nPreferences,
  SelectPageErrorResult,
  SelectPage,
  TokenEndpointAuthMethod,
  User,
  UserProfile,
} from '@thunderid/node';
import type {JWTPayload} from 'jose';

/**
 * Configuration for the ThunderID Nuxt module.
 * Extends `AuthClientConfig` from `@thunderid/node` for 1:1 SDK parity.
 */
/**
 * Nitro storage mount names for the module's data: one for everything, or one for each kind of data.
 */
export type ThunderIDNuxtStorage =
  | string
  | {
      persisted?: string;
      session?: string;
      sessionState?: string;
      transient?: string;
    };

export interface ThunderIDNuxtConfig extends Omit<AuthClientConfig, 'baseUrl' | 'storage'> {
  /**
   * Base URL of the ThunderID server. Optional here because `NUXT_PUBLIC_THUNDERID_BASE_URL` can supply it, and the
   * server refuses to initialize when neither does.
   *
   * To sign in with a standard OpenID Connect provider other than ThunderID, set it to the provider's issuer URL.
   * Features that only ThunderID serves, such as the flow APIs, `/users/me` and branding from flow metadata, are
   * skipped.
   */
  baseUrl?: string;
  /**
   * OpenID Connect back-channel logout. When enabled, the module serves
   * `POST /api/auth/backchannel-logout` (or `path`), which ThunderID calls when a session this
   * application took part in ends. Register that URL as the application's back-channel logout URI.
   */
  backchannelLogout?: {
    enabled?: boolean;
    /** Route of the handler. Defaults to `/api/auth/backchannel-logout`. */
    path?: string;
    /**
     * Name of a Nitro storage mount point that records ended sessions. Needed when more than one
     * instance of the application runs. Defaults to the memory of this process.
     */
    store?: string;
  };
  /**
   * Opt-in admin (management) surface. When `true`, the module serves `POST /api/auth/management`, which
   * performs a management API request with the signed-in user's server-held session, installs it as the
   * `http.fetcher` of the management composables, and auto-imports the admin components (`UserList`,
   * `GroupMembers`, `RoleAssignments`, ... and their `Base*` variants) and composables (`useManagementRequestConfig`,
   * `useGrantedPermissions`) from `@thunderid/vue`. Nothing is served by default.
   *
   * The route only reaches the management collections that `@thunderid/node` allowlists in
   * `MANAGEMENT_COLLECTIONS` (applications, users, groups, roles, agents, user and agent types, and the
   * other administration collections), and the management API still decides what the signed-in user may do.
   */
  management?: boolean;
  /**
   * Opt-in management pickers. `UserSelect`, `AuthFlowSelect` and `UserTypeSelect` load their options through a server
   * route that lists the users, authentication flows or user types with the signed-in user's own session, so each
   * route and its component are registered only for the picker that is turned on. Nothing is served by default.
   *
   * The management API still decides what the signed-in user may see.
   */
  resourcePickers?: {
    /** Serves `GET /api/auth/auth-flows` and registers `AuthFlowSelect`. */
    authFlows?: boolean;
    /** Serves `GET /api/auth/user-types` and registers `UserTypeSelect`. */
    userTypes?: boolean;
    /** Serves `GET /api/auth/users` and registers `UserSelect`. */
    users?: boolean;
  };
  /** Secret for signing session JWTs (use THUNDERID_SESSION_SECRET env var) */
  sessionSecret?: string;
  /**
   * Where the module keeps sessions and sign-ins in progress: the name of a Nitro storage mount point, or a mount
   * for each kind of data (`session`, `sessionState`, `transient`, `persisted`; a kind left out goes to `session`).
   * The session cookie then carries only a sealed reference to the session, so the access and refresh tokens never
   * reach the browser, every instance that shares the mount shares the sessions, and removing a session from it
   * ends the session at once. Back-channel logouts are recorded there too, unless `backchannelLogout.store` names
   * another mount. Point the mount at Redis (or any unstorage driver) in `nitro.storage`. Without it, sessions are
   * kept in the session cookie.
   *
   * @example
   * ```ts
   * export default defineNuxtConfig({
   *   nitro: {storage: {sessions: {driver: 'redis', url: process.env.REDIS_URL}}},
   *   thunderid: {storage: 'sessions'},
   * });
   * ```
   */
  storage?: ThunderIDNuxtStorage;
  /**
   * Flow Secret for this app. Sent in the `Flow-Secret` request header to authenticate the app
   * when an embedded (app-native) flow starts (use THUNDERID_FLOW_SECRET env var). Server-only,
   * never exposed to the browser.
   */
  flowSecret?: string;
  /** Platform identifier */
  platform?: any;
  /**
   * Vendor/brand namespace used to prefix Nuxt `useState` keys, the
   * `event.context` namespace, and other server-side identifiers.
   * Override this when white-labeling the SDK under a different brand.
   *
   * Note: this is unrelated to the module's Nuxt config key (`thunderid: {...}`
   * in `nuxt.config.ts`), which is fixed and not affected by this option.
   *
   * @default 'thunderid'
   */
  vendor?: string;
}

/**
 * Payload stored in the session JWT cookie.
 */
export interface ThunderIDSessionPayload extends JWTPayload {
  accessToken: string;
  /** Unix timestamp (seconds) when the access token expires. Used for proactive refresh. */
  accessTokenExpiresAt?: number;
  exp: number;
  iat: number;
  /** Raw ID token string (for userinfo derivation without in-memory store). */
  idToken?: string;
  organizationId?: string;
  /** Refresh token for obtaining new access tokens without re-authentication. */
  refreshToken?: string;
  scopes: string;
  sessionId: string;
  /** The server session this session joined, from the `sid` of the ID token. */
  sid?: string;
  /** Unix timestamp (seconds) of the sign-in. Kept when the cookie is re-issued on token refresh. */
  signedInAt?: number;
  sub: string;
}

/**
 * Payload stored in the temporary session JWT cookie (during OAuth flow).
 */
export interface ThunderIDTempSessionPayload extends JWTPayload {
  /** URL to redirect to after successful sign-in */
  returnTo?: string;
  sessionId: string;
  type: 'temp';
}

/**
 * Full SSR payload resolved by the Nitro plugin on each page request.
 * Written to `event.context[vendor].ssr` (default vendor: `'thunderid'`, i.e.
 * `event.context.thunderid.ssr`) and subsequently seeded into hydrated
 * `useState` keys so the client never re-fetches on first render.
 */
export interface ThunderIDSSRData {
  isSignedIn: boolean;
  /**
   * The organization unit the session was issued for, from the ID token's `ouId`, `ouHandle` and `ouName`
   * claims, or `null` when they are absent. For display only.
   */
  organizationUnit?: CurrentOrganizationUnit | null;
  /**
   * The base URL actually used for this request.
   * Equals `${baseUrl}/o` when the user is acting within an organisation
   * (derived from the `user_org` claim in the ID token), otherwise equals
   * the configured `baseUrl`.
   */
  resolvedBaseUrl: string | null;
  session: ThunderIDSessionPayload | null;
  user: User | null;
  /** Flattened user profile + raw profile (null when `preferences.user.fetchUserProfile` is false). */
  userProfile: UserProfile | null;
  /** User schema metadata from /users/me/meta (null when `preferences.user.fetchUserProfile` is false). */
  userSchema?: Record<string, AttributeSchema> | null;
  /** Self-service flow handles from the same /users/me/meta response, null when it was not read. */
  selfFlows?: SelfFlows | null;
}

/**
 * Auth state hydrated from server to client via useState.
 */
export interface ThunderIDAuthState {
  /** When the access token expires, in seconds since the epoch. Read by `backend`-mode apps. */
  expiresAt?: number;
  isLoading: boolean;
  isSignedIn: boolean;
  /** Organization the session acts within, from the session's `organizationId`. */
  organizationId?: string;
  /** The organization unit the session was issued for, from its ID token claims. For display only. */
  organizationUnit?: CurrentOrganizationUnit | null;
  /** The same as `scopes`, under the name the BFF contract gives it. Read by `backend`-mode apps. */
  scope?: string;
  /** Space-separated scopes granted to the session, from the session's `scopes`. */
  scopes?: string;
  user: User | null;
}

/**
 * Result of a select page route (`GET /api/auth/users`, `/api/auth/auth-flows`, `/api/auth/user-types`):
 * one normalized page, or why it could not be loaded. Always carried in the body of a `200` response, since
 * a `401` means the caller's own session is invalid, not that the directory call failed.
 */
/**
 * Body of `POST /api/auth/management`: one management API request as the core API function built it.
 */
export interface ThunderIDManagementRequest {
  /** JSON request body, already serialized. */
  body?: string;
  method?: string;
  url: string;
}

/**
 * Response of `POST /api/auth/management`: the upstream status, and its reply on success. A failure
 * carries a message built on the server, never the text of the upstream reply.
 */
export interface ThunderIDManagementResult {
  body: string;
  status: number;
  statusText: string;
}

export type ThunderIDSelectPageResult = {page: SelectPage; success: true} | ({success: false} & SelectPageErrorResult);

/** Result of `GET /api/auth/users`. */
export type ThunderIDGetUsersResult = ThunderIDSelectPageResult;

/** Result of `GET /api/auth/auth-flows`. */
export type ThunderIDGetAuthFlowsResult = ThunderIDSelectPageResult;

/** Result of `GET /api/auth/user-types`. */
export type ThunderIDGetUserTypesResult = ThunderIDSelectPageResult;
