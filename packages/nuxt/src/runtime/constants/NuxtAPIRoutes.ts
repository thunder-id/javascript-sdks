// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * Nitro API route paths registered by the ThunderID Nuxt SDK.
 *
 * Single source of truth for the `/api/auth/*` paths registered as server
 * handlers in `module.ts` and consumed across `runtime/composables/useThunderID.ts`,
 * `runtime/components/ThunderIDRoot.ts`, `runtime/plugins/thunderid.ts`,
 * `runtime/middleware/defineThunderIDMiddleware.ts`, and
 * `runtime/server/plugins/thunderid-ssr.ts`. Update a route here, not at each
 * call site.
 *
 * @example
 * ```typescript
 * await $fetch(NuxtAPIRoutes.SIGN_IN, { method: 'POST' });
 * ```
 */
const NuxtAPIRoutes: {
  AUTH_FLOWS: string;
  BACKCHANNEL_LOGOUT: string;
  CALLBACK: string;
  CHECK_SESSION: string;
  MANAGEMENT: string;
  META: string;
  PROXY: string;
  REFRESH: string;
  SESSION: string;
  SIGN_IN: string;
  SIGN_OUT: string;
  SIGN_UP: string;
  SWITCH: string;
  TOKEN: string;
  USER: string;
  USER_AGENTS: string;
  USER_CREDENTIALS: string;
  USER_ORGANIZATION_UNITS: string;
  USER_PROFILE: string;
  USER_SELF_FLOW: string;
  USER_SESSIONS: string;
  USER_TYPES: string;
  USERS: string;
} = {
  /** Loads one page of authentication flows for an `AUTH_FLOW_SELECT` picker, using the signed-in session. */
  AUTH_FLOWS: '/api/auth/auth-flows',
  /** Receives a back-channel logout token from ThunderID. Served only when enabled. */
  BACKCHANNEL_LOGOUT: '/api/auth/backchannel-logout',
  /** Resolves the OAuth callback and completes sign-in. */
  CALLBACK: '/api/auth/callback',
  /** Reports whether the session is still live, without refreshing it, for `backend`-mode apps to poll. */
  CHECK_SESSION: '/api/auth/checksession',
  /** Performs (POST) one management API request with the signed-in session. Served only when `management` is on. */
  MANAGEMENT: '/api/auth/management',
  /** Serves flow metadata (design config + i18n bundle). */
  META: '/api/auth/meta',
  /** Forwards an API call to ThunderID with the session's access token, for `backend`-mode apps. */
  PROXY: '/api/auth/proxy',
  /** Refreshes the session's tokens, for `backend`-mode apps. */
  REFRESH: '/api/auth/refresh',
  /** Returns the current server-verified session. */
  SESSION: '/api/auth/session',
  /** Starts (embedded) or redirects to (redirect flow) sign-in. */
  SIGN_IN: '/api/auth/signin',
  /** Clears the session and returns a post-sign-out redirect URL. */
  SIGN_OUT: '/api/auth/signout',
  /** Starts (embedded) or redirects to (redirect flow) sign-up. */
  SIGN_UP: '/api/auth/signup',
  /** Switches (POST) the session to another organization unit with its device secret, without leaving the page. */
  SWITCH: '/api/auth/switch',
  /** Returns the current access token. */
  TOKEN: '/api/auth/token',
  /** Returns the current user object. */
  USER: '/api/auth/user',
  /**
   * The signed-in user's personal agents, using the signed-in session: list (GET), suspend all (POST `/suspend`),
   * and one agent at `/{id}`: read (GET), update (PUT), delete (DELETE), suspend and unsuspend (POST `/suspend`,
   * `/unsuspend`).
   */
  USER_AGENTS: '/api/auth/user/agents',
  /** Updates (PATCH) one of the signed-in user's own credentials, e.g. `password`. */
  USER_CREDENTIALS: '/api/auth/user/credentials',
  /** Lists (GET) the organization units the signed-in user can access, using the signed-in session. */
  USER_ORGANIZATION_UNITS: '/api/auth/user/organization-units',
  /** Fetches (GET) and updates (PATCH) the user profile. */
  USER_PROFILE: '/api/auth/user/profile',
  /** Executes (POST) one step of a `SELF` flow, such as attribute verification, for the signed-in user. */
  USER_SELF_FLOW: '/api/auth/user/self-flow',
  /** Lists (GET) and revokes (DELETE) the signed-in user's sessions, SSO and direct; `/:sessionId` revokes (DELETE) one. */
  USER_SESSIONS: '/api/auth/user/sessions',
  /** Loads one page of user types for a `USER_TYPE_SELECT` picker, using the signed-in session. */
  USER_TYPES: '/api/auth/user-types',
  /** Loads one page of the user directory for a `USER_SELECT` picker, using the signed-in session. */
  USERS: '/api/auth/users',
} as const;

export default NuxtAPIRoutes;
