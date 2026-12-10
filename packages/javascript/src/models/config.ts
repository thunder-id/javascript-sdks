// Copyright 2025-2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import type {BackendEndpoints} from './backend';
import {ComponentsExtensions} from './extensions/components';
import type {AuthorizationDetail} from './oauth-request';
import type {OAuthResponseMode} from './oauth-response';
import type {OIDCEndpoints} from './oidc-endpoints';
import type {TelemetryConfig} from './telemetry';
import {TokenEndpointAuthMethod} from './token-endpoint-auth';
import {RecursivePartial} from './utility-types';
import {I18nBundle} from '../i18n/models/i18n';
import {ThemeConfig, ThemeMode} from '../theme/types';

/**
 * Interface representing the additional parameters to be sent in the sign-in request.
 * This can include custom parameters that your authorization server supports.
 * These parameters will be included in the authorization request sent to the server.
 * If not provided, no additional parameters will be sent.
 *
 * @example
 * signInOptions: { prompt: "login", fidp: "OrganizationSSO" }
 */
export type SignInOptions = Record<string, any>;

/**
 * Interface representing the additional parameters to be sent in the sign-out request.
 * This can include custom parameters that your authorization server supports.
 * These parameters will be included in the sign-out request sent to the server.
 * If not provided, no additional parameters will be sent.
 *
 * @example
 * signOutOptions: { idTokenHint: "your-id-token-hint" }
 */
export type SignOutOptions = Record<string, unknown>;

/**
 * Interface representing the additional parameters to be sent in the sign-up request.
 * This can include custom parameters that your authorization server supports.
 * These parameters will be included in the sign-up request sent to the server.
 * If not provided, no additional parameters will be sent.
 *
 * @example
 * signUpOptions: { appId: "your-app-id" }
 */
export type SignUpOptions = Record<string, unknown>;

/**
 * Options for the ThunderID SSO session. See {@link BaseConfig.session}.
 */
export interface SessionConfig {
  /**
   * How often to ask the app's backend whether the session is still live, in seconds. Only applies
   * when sign-in runs on a backend (`endpoints.backend`): the backend's check endpoint reports
   * liveness without refreshing the session or counting as activity, so polling it does not keep an
   * idle session alive. Unset or `0` leaves only the check that runs when the page regains focus.
   * @default 0
   */
  checkInterval?: number;

  /**
   * Silent sign-in: a `prompt=none` authorize request in a hidden iframe that signs the user in from
   * an existing ThunderID SSO session without any interaction.
   */
  silentSignIn?: SilentSignInConfig;
}

/**
 * Options for silent sign-in. See {@link SessionConfig.silentSignIn}.
 */
export interface SilentSignInConfig {
  /**
   * Before `signIn()` redirects to the authorization endpoint, try a silent sign-in first. When the
   * SSO session exists the user is signed in without leaving the application; otherwise the redirect
   * continues as usual. Skipped when the sign-in options set their own `prompt`.
   * @default false
   */
  beforeRedirect?: boolean;

  /**
   * How long to wait for a silent sign-in response, in milliseconds, before treating the user as
   * signed out. Applies to `signInSilently()` and to `beforeRedirect`.
   * @default 10000
   */
  timeout?: number;
}

/**
 * The organization unit a switch moved the session to. See {@link OrganizationUnitSwitchConfig.onSwitch}.
 */
export interface SwitchedOrganizationUnit {
  /** The organization unit's identifier. */
  id: string;
}

/**
 * Where an organization unit switch was made. See {@link OrganizationUnitSwitchConfig.onSwitch}.
 */
export interface OrganizationUnitSwitchContext {
  /**
   * `true` in the tab that switched; `false` in another tab on the same backend session, which the
   * switch moved without it asking (backend mode only).
   */
  initiatedHere: boolean;
}

/**
 * What the app does after an organization unit switch. See {@link OrganizationUnitsConfig.switch}.
 */
export interface OrganizationUnitSwitchConfig {
  /**
   * The page to load after a switch, when `onSwitch` is not set: a path starts at the page's origin.
   * Every tab the switch moved loads it, the one that switched included. Unset, the tab that switched
   * stays where it is and the other tabs load their page again. Set it when a page may belong to the
   * previous unit, such as to the app's home.
   */
  afterSwitchUrl?: string;

  /**
   * Called after the session moves to another organization unit, in every tab it moved. The session
   * is read again first, so the signed-in user is the unit's when it runs. Setting it replaces the
   * default, so the app decides what each tab does.
   *
   * - In the tab that switched (`initiatedHere: true`): after `switchOrganizationUnit()` completes on
   *   the page. A switch that leaves the page to sign in again does not call it.
   * - In the app's other tabs (`initiatedHere: false`), in backend mode: a switch made in place keeps
   *   the backend session and changes its unit, so the other tabs on that session (those sharing its
   *   `ouSwitch` endpoint) are told. Without `onSwitch`, they load the page again (or
   *   `afterSwitchUrl`), so nothing of the previous unit stays on screen.
   *
   * @example
   * onSwitch: (unit, {initiatedHere}) => {
   *   if (!initiatedHere) showNotice(`Switched to another organization in another tab.`);
   *   queryClient.clear();
   *   navigate('/');
   * }
   */
  onSwitch?: (unit: SwitchedOrganizationUnit, context: OrganizationUnitSwitchContext) => void | Promise<void>;
}

/**
 * Organization unit behavior. See {@link BaseConfig.organizationUnits}.
 */
export interface OrganizationUnitsConfig {
  /** What happens after a switch to another organization unit (`switchOrganizationUnit()`). */
  switch?: OrganizationUnitSwitchConfig;
}

export interface BaseConfig<T = unknown> extends WithPreferences, WithExtensions {
  /**
   * Optional RFC 9396 authorization details to request, sent as the JSON-encoded `authorization_details`
   * parameter on the authorization request, and on the token request under the `client_credentials` grant.
   * Each entry names its `type`; the members that type defines go alongside it.
   * The authorization details the server granted are returned on the token response (`authorizationDetails`
   * from `signIn` on a server SDK). A browser app reads them from the `authorization_details` claim of the
   * access token.
   * The user consents to authorization details only on a hosted (redirect-based) sign-in, where the
   * authorization server renders the consent; an app-native sign-in flow cannot carry them.
   *
   * @see {@link https://datatracker.ietf.org/doc/html/rfc9396}
   *
   * @example
   * authorizationDetails: [{type: "payment_initiation", actions: ["initiate"], instructedAmount: {currency: "EUR", amount: "123.50"}}]
   */
  authorizationDetails?: AuthorizationDetail[];

  /**
   * Whether to enable PKCE (Proof Key for Code Exchange) for the authorization request.
   * Defaults to `true`. Disable only if your authorization server does not support PKCE.
   *
   * @default true
   * @see {@link https://datatracker.ietf.org/doc/html/rfc7636}
   */
  enablePKCE?: boolean;

  /**
   * Optional prompt value to include in the authorization request.
   * Controls the authentication UI behavior (e.g., `"login"`, `"none"`, `"consent"`).
   */
  prompt?: string;

  /**
   * Push the authorization request to the server's pushed authorization request endpoint
   * (RFC 9126, `/oauth2/par`) and redirect with the returned `request_uri` only. Redirect mode only.
   *
   * The request is always pushed when the server's metadata sets
   * `require_pushed_authorization_requests`; setting this to `false` never stops that.
   *
   * @default false
   * @see {@link https://datatracker.ietf.org/doc/html/rfc9126}
   */
  pushedAuthorizationRequests?: boolean;

  /**
   * OAuth 2.0 response mode for the authorization request.
   * Controls how the authorization server delivers the response.
   *
   * @default 'query'
   */
  responseMode?: OAuthResponseMode;

  /**
   * Whether to include cookies in access-token, refresh-token, and custom-grant requests.
   * Set to `false` for cross-origin requests where cookies should not be forwarded.
   *
   * @default true
   */
  sendCookiesInRequests?: boolean;

  /**
   * Whether to include the ID token as `id_token_hint` in the RP-initiated logout request.
   *
   * By default the `id_token_hint` parameter is sent to the `end_session_endpoint` whenever an ID
   * token is available (recommended by OIDC RP-Initiated Logout, and required by some OPs alongside
   * `post_logout_redirect_uri`), falling back to `client_id` otherwise. Set to `false` to always
   * send `client_id` instead of `id_token_hint`.
   *
   * @default true
   */
  sendIdTokenInLogoutRequest?: boolean;

  /**
   * Whether `signOut()` performs OIDC RP-Initiated Logout at the OP's `end_session_endpoint`.
   *
   * Enabled by default: `signOut()` clears the local session and redirects the browser to the
   * `end_session_endpoint` so the OP can terminate its own session, falling back to a local-only
   * sign out when no `end_session_endpoint` is advertised or the sign-out URL cannot be built. The
   * request includes `id_token_hint` automatically when an ID token is available (see
   * `sendIdTokenInLogoutRequest`). Set to `false` to force a local-only sign out.
   *
   * @default true
   */
  rpInitiatedLogout?: boolean;

  /**
   * Optional URL where the authorization server should redirect after authentication.
   * This must match one of the allowed redirect URIs configured in your IdP.
   * If not provided, the framework layer will use the default redirect URL based on the application type.
   *
   * @example
   * For development: "http://localhost:3000/api/auth/callback"
   * For production: "https://your-app.com/api/auth/callback"
   */
  afterSignInUrl?: string | undefined;

  /**
   * Optional URL where the authorization server should redirect after sign out.
   * This must match one of the allowed post logout redirect URIs configured in your IdP
   * and is used to redirect the user after they have signed out.
   * If not provided, the framework layer will use the default sign out URL based on the
   *
   * @example
   * For development: "http://localhost:3000/api/auth/signout"
   * For production: "https://your-app.com/api/auth/signout"
   */
  afterSignOutUrl?: string | undefined;

  /**
   * A list of external API base URLs that the SDK is allowed to attach access tokens to when making HTTP requests.
   *
   * When making authenticated HTTP requests using the SDK's HTTP client, the access token will only be attached
   * to requests whose URLs start with one of these specified base URLs. This provides a security layer by
   * preventing tokens from being sent to unauthorized servers.
   *
   * @remarks
   * - This is only applicable when the storage type is `webWorker`.
   * - Each URL should be a base URL without trailing slashes (e.g., "https://api.example.com").
   * - The SDK will check if the request URL starts with any of these base URLs before attaching the token.
   * - If a request is made to a URL that doesn't match any of these base URLs, an error will be thrown.
   *
   * @example
   * allowedExternalUrls: ["https://api.example.com", "https://api.another-service.com"]
   */
  allowedExternalUrls?: string[];

  /**
   * Optional UUID of the ThunderID application.
   * This is used to identify the application in the ThunderID identity server for Application Branding,
   * obtaining the access URL in the sign-up flow, etc.
   * If not provided, the framework layer will use the default application ID based on the application.
   */
  applicationId?: string | undefined;

  /**
   * Vendor/brand namespace used to prefix storage keys, cookie names, and CSS class names
   * generated by the SDK. Override this when white-labeling the SDK under a different brand.
   * @default 'thunderid'
   */
  vendor?: string;

  /**
   * The base URL of the ThunderID identity server.
   * Example: "https://localhost:8090"
   *
   * To sign in with a standard OpenID Connect provider other than ThunderID, set `baseUrl` to the provider's
   * issuer URL. The SDK discovers the provider's endpoints from `{baseUrl}/.well-known/openid-configuration` and
   * runs the redirect-based sign-in. Features that only ThunderID serves, such as the flow APIs, `/users/me` and
   * branding from flow metadata, are skipped, and the SDK falls back to its defaults and the ID token claims.
   *
   * Optional when `endpoints.wellKnown` names the provider's discovery document, which the redirect-based
   * sign-in then takes its endpoints from.
   */
  baseUrl?: string | undefined;

  /**
   * The client ID obtained from the ThunderID application registration.
   * This is used to identify your application during authentication.
   */
  clientId?: string | undefined;

  /**
   * Optional client secret for the application.
   * Only required when using confidential client flows.
   * Not recommended for public clients like browser applications.
   */
  clientSecret?: string | undefined;

  /**
   * OpenID Connect discovery configuration.
   * Controls how the SDK resolves endpoint URLs from the authorization server.
   * Each discovery mechanism is independently configurable.
   *
   * @example
   * // Use a custom well-known discovery document URL
   * discovery: { wellKnown: { endpoint: "https://custom.example.com/.well-known/openid-configuration" } }
   *
   * @example
   * // Disable well-known discovery entirely
   * discovery: { wellKnown: { enabled: false } }
   */
  discovery?: {
    /**
     * Configuration for OpenID Connect Discovery via the well-known endpoint (RFC 8414).
     * The SDK fetches `{baseUrl}/oauth2/token/.well-known/openid-configuration` by default.
     */
    wellKnown?: {
      /**
       * Whether to fetch and use the well-known discovery document to resolve endpoint URLs.
       * @default true
       */
      enabled?: boolean;
    };
  };

  /**
   * Optional overrides for the endpoint URLs the SDK talks to.
   *
   * Two independent groups live here:
   *
   * - **OIDC/OAuth endpoints** (`authorization`, `token`, `userInfo`, `jwks`, `introspection`,
   *   `endSession`, `wellKnown`) — by default derived from the well-known discovery document at
   *   `{baseUrl}/oauth2/token/.well-known/openid-configuration`. Individual overrides take
   *   precedence over values resolved from the discovery document.
   * - **Resource-server endpoints** (`flowExecute`, `flowMeta`, `usersMe`, `usersMeCredentials`, `usersMeSessions`, and the
   *   management collections `applications`, `users`, `userTypes`, `flows`, `agents`, `agentTypes`, `roles`, `groups`,
   *   `organizationUnits`, `resourceServers`, `connections`, `notificationTemplates`, `design`, `i18n`,
   *   `serverConfig`, `gateways`, `variables`, `secrets`, `configurationVersions`, `import`, `export`,
   *   `credentialConfigurations`, `presentationDefinitions`, `clientRegistrations`, `projects`,
   *   `authorizationDetailTypes`) —
   *   by default derived by concatenating `baseUrl` with a fixed path (e.g. `{baseUrl}/flow/execute`).
   *   These do not participate in OIDC discovery.
   *
   * Split these two groups when the OAuth authorization server (IdP) and the ThunderID resource
   * server are different hosts — for example, when two ThunderID instances are connected as trusted
   * issuers. Point `baseUrl` (and hence the OAuth/discovery endpoints) at the authorization server,
   * and override the resource-server endpoints to target the resource server that actually owns the
   * users and flows.
   *
   * @example
   * endpoints: {
   *   wellKnown: "https://custom-domain.example.com/.well-known/openid-configuration",
   *   authorization: "https://custom-domain.example.com/oauth2/authorize",
   * }
   *
   * @example
   * // Trusted-issuer setup: OAuth on the authorization server, resource APIs on the resource server.
   * baseUrl: "https://idp.example.com",
   * endpoints: {
   *   flowExecute: "https://rs.example.com/flow/execute",
   *   flowMeta: "https://rs.example.com/flow/meta",
   *   usersMe: "https://rs.example.com/users/me",
   *   usersMeMeta: "https://rs.example.com/users/me/meta",
   * }
   */
  endpoints?: {
    /**
     * The agents collection URL used by the agent management operations.
     * A single agent is addressed as `{agents}/{id}`.
     * If not provided, defaults to `{baseUrl}/agents`.
     */
    agents?: string;
    /**
     * The agent types collection URL used by the agent type management operations.
     * If not provided, defaults to `{baseUrl}/agent-types`.
     */
    agentTypes?: string;
    /**
     * The applications collection URL used by the application management operations.
     * A single application is addressed as `{applications}/{id}`.
     * If not provided, defaults to `{baseUrl}/applications`.
     */
    applications?: string;
    /**
     * The authorization endpoint URL.
     * If not provided, resolved from the well-known discovery document.
     */
    authorization?: string;
    /**
     * The authorization details types collection URL used by the authorization details type management
     * operations. A single type is addressed as `{authorizationDetailTypes}/{id}`.
     * If not provided, defaults to `{baseUrl}/authorization-detail-types`.
     */
    authorizationDetailTypes?: string;
    /**
     * The app backend's auth endpoints. Setting them hands sign-in to the backend: the SDK then signs
     * in, reads the session, and sends API calls through the backend, and never holds a token.
     * Browser clients only. Unset entries default to a fixed path under `/api/auth`.
     */
    backend?: BackendEndpoints;
    /**
     * The dynamic client registration collection URL used by the client registration operations.
     * A single registration is addressed as `{clientRegistrations}/{clientId}`.
     * If not provided, defaults to `{baseUrl}/oauth2/dcr/register`.
     */
    clientRegistrations?: string;
    /**
     * The configuration versions collection URL used by the configuration versions management operations.
     * A single version is addressed as `{configurationVersions}/{version}`.
     * If not provided, defaults to `{baseUrl}/configuration-versions`.
     */
    configurationVersions?: string;
    /**
     * The connections collection URL used by the connections management operations.
     * The connections of a type are addressed as `{connections}/{type}`, and one of them as `{connections}/{type}/{id}`.
     * If not provided, defaults to `{baseUrl}/connections`.
     */
    connections?: string;
    /**
     * The OpenID4VCI credential configurations collection URL used by the credential configuration
     * operations. A single configuration is addressed as `{credentialConfigurations}/{id}`.
     * If not provided, defaults to `{baseUrl}/openid4vci/credential-configurations`.
     */
    credentialConfigurations?: string;
    /**
     * The design collection URL used by the theme, layout and design resolution operations.
     * Themes are addressed as `{design}/themes`, layouts as `{design}/layouts`.
     * If not provided, defaults to `{baseUrl}/design`.
     */
    design?: string;
    /**
     * The end-session (logout) endpoint URL.
     * If not provided, resolved from the well-known discovery document.
     */
    endSession?: string;
    /**
     * The export endpoint URL used by the configuration export operation.
     * If not provided, defaults to `{baseUrl}/export`.
     */
    export?: string;
    /**
     * The flow execution endpoint URL used by the embedded sign-in, sign-up, recovery, and user
     * onboarding flows.
     * If not provided, defaults to `{baseUrl}/flow/execute`.
     */
    flowExecute?: string;
    /**
     * The flow metadata endpoint URL used to resolve flow/branding metadata.
     * If not provided, defaults to `{baseUrl}/flow/meta`.
     */
    flowMeta?: string;
    /**
     * The flows collection URL used by the flow management operations.
     * A single flow is addressed as `{flows}/{id}`.
     * If not provided, defaults to `{baseUrl}/flows`.
     */
    flows?: string;
    /**
     * The gateways collection URL used by the gateway management operations.
     * A single gateway is addressed as `{gateways}/{id}`, and its values as `{gateways}/{id}/variables` and
     * `{gateways}/{id}/secrets`.
     * If not provided, defaults to `{baseUrl}/gateways`.
     */
    gateways?: string;
    /**
     * The groups collection URL used by the group management operations.
     * A single group is addressed as `{groups}/{id}`, and its members as `{groups}/{id}/members`.
     * If not provided, defaults to `{baseUrl}/groups`.
     */
    groups?: string;
    /**
     * The i18n collection URL used by the translation management operations.
     * Languages are addressed as `{i18n}/languages`.
     * If not provided, defaults to `{baseUrl}/i18n`.
     */
    i18n?: string;
    /**
     * The import endpoint URL used by the configuration import operations.
     * If not provided, defaults to `{baseUrl}/import`.
     */
    import?: string;
    /**
     * The introspection endpoint URL.
     * If not provided, resolved from the well-known discovery document.
     */
    introspection?: string;
    /**
     * The JSON Web Key Set (JWKS) endpoint URL used to fetch public keys for token verification.
     * If not provided, resolved from the well-known discovery document.
     */
    jwks?: string;
    /**
     * The notification templates collection URL used by the notification template operations.
     * The templates of a channel are addressed as `{notificationTemplates}/{channel}/templates`.
     * If not provided, defaults to `{baseUrl}/notification-templates`.
     */
    notificationTemplates?: string;
    /**
     * The organization units collection URL used by the organization unit management operations.
     * A single organization unit is addressed as `{organizationUnits}/{id}`, or by its handle path as
     * `{organizationUnits}/tree/{path}`.
     * If not provided, defaults to `{baseUrl}/organization-units`.
     */
    organizationUnits?: string;
    /**
     * The OpenID4VP presentation definitions collection URL used by the presentation definition
     * operations. A single definition is addressed as `{presentationDefinitions}/{id}`.
     * If not provided, defaults to `{baseUrl}/openid4vp/presentation-definitions`.
     */
    presentationDefinitions?: string;
    /**
     * The projects collection URL used by the project management operations.
     * A single project is addressed as `{projects}/{id}`.
     * If not provided, defaults to `{baseUrl}/projects`.
     */
    projects?: string;
    /**
     * The resource servers collection URL used by the resource server, resource and action operations.
     * A single resource server is addressed as `{resourceServers}/{id}`.
     * If not provided, defaults to `{baseUrl}/resource-servers`.
     */
    resourceServers?: string;
    /**
     * The token endpoint URL.
     * If not provided, resolved from the well-known discovery document.
     */
    token?: string;
    /**
     * The userinfo endpoint URL.
     * If not provided, resolved from the well-known discovery document.
     */
    userInfo?: string;
    /**
     * The roles collection URL used by the role management operations.
     * A single role is addressed as `{roles}/{id}`, and its assignments as `{roles}/{id}/assignments`.
     * If not provided, defaults to `{baseUrl}/roles`.
     */
    roles?: string;
    /**
     * The secrets collection URL used by the server-level secret operations.
     * A single secret is addressed as `{secrets}/{name}`.
     * If not provided, defaults to `{baseUrl}/secrets`.
     */
    secrets?: string;
    /**
     * The server configuration collection URL used by the server configuration operations.
     * A single section is addressed as `{serverConfig}/{name}`.
     * If not provided, defaults to `{baseUrl}/server-config`.
     */
    serverConfig?: string;
    /**
     * The users collection URL used by the user management operations.
     * A single user is addressed as `{users}/{id}`.
     * If not provided, defaults to `{baseUrl}/users`.
     */
    users?: string;
    /**
     * The current-user profile endpoint URL used to fetch and update the signed-in user's profile.
     * If not provided, defaults to `{baseUrl}/users/me`.
     */
    usersMe?: string;
    /**
     * The collection URL of the agents the signed-in user owns, used by the personal agent self-service
     * operations. A single agent is addressed as `{usersMeAgents}/{id}`.
     * If not provided, defaults to `{baseUrl}/users/me/agents`.
     */
    usersMeAgents?: string;
    /**
     * The self-service credential update endpoint URL used to change one of the signed-in
     * user's own credentials (for example `password` or `pin`).
     * If not provided, defaults to `{baseUrl}/users/me/update-credentials`.
     */
    usersMeCredentials?: string;
    /**
     * The user profile schema metadata endpoint URL used to fetch profile schema attributes.
     * If not provided, defaults to `{baseUrl}/users/me/meta`.
     */
    usersMeMeta?: string;
    /**
     * The endpoint URL that lists the organization units the signed-in user can access.
     * If not provided, defaults to `{baseUrl}/users/me/ous`.
     */
    usersMeOrganizationUnits?: string;
    /**
     * The self-service sessions collection URL used to list and revoke the signed-in user's
     * sessions. A single session is addressed as `{usersMeSessions}/{id}`.
     * If not provided, defaults to `{baseUrl}/users/me/sessions`.
     */
    usersMeSessions?: string;
    /**
     * The signed-in user's passkeys collection URL. Adding a passkey uses `{usersMePasskeys}/register/start`
     * and `{usersMePasskeys}/register/finish`, and a single passkey is addressed as `{usersMePasskeys}/{id}`.
     * If not provided, defaults to `{baseUrl}/users/me/passkeys`.
     */
    usersMePasskeys?: string;
    /**
     * The user types collection URL used by the user type listing operation.
     * If not provided, defaults to `{baseUrl}/user-types`.
     */
    userTypes?: string;
    /**
     * The variables collection URL used by the server-level variable operations.
     * A single variable is addressed as `{variables}/{name}`.
     * If not provided, defaults to `{baseUrl}/variables`.
     */
    variables?: string;
    /**
     * The OpenID Connect discovery document URL.
     * Defaults to `{baseUrl}/oauth2/token/.well-known/openid-configuration`.
     */
    wellKnown?: string;
  };

  /**
   * Optional instance ID for multi-auth context support.
   * Use this when you need multiple authentication contexts in the same application.
   */
  instanceId?: number;

  /**
   * Authentication interaction mode.
   *
   * - `'redirect'` (default) — standard OAuth 2.0 authorization-code redirect flow.
   * - `'embedded'` — app-native embedded flow; the server SDK drives the step-by-step
   *   authentication without a browser redirect to the identity provider.
   *
   * @default 'redirect'
   */
  mode?: 'redirect' | 'embedded';

  /**
   * The OAuth 2.0 grant type this client uses to obtain access tokens.
   *
   * - `'authorization_code'` (default) — standard user sign-in flow. `getAccessToken()`
   *   only ever reads from the stored session; it never fetches a token on its own.
   * - `'client_credentials'` — machine-to-machine flow (RFC 6749 §4.4). There's no user
   *   and no sign-in step: `getAccessToken()` fetches (and transparently caches/refreshes)
   *   a token for the service itself, using `clientId`/`clientSecret`.
   *
   * @default 'authorization_code'
   */
  grantType?: 'authorization_code' | 'client_credentials';

  /**
   * Configuration for chaining authentication across multiple organization contexts.
   * Used when you need to authenticate a user in one organization using credentials
   * from another organization context.
   */
  organizationChain?: {
    /**
     * Instance ID of the source organization context to retrieve access token from for organization token exchange.
     * Used in linked organization scenarios to automatically fetch the source organization's access token.
     */
    sourceInstanceId?: number;
    /**
     * Organization ID for the target organization.
     * When provided with sourceInstanceId, triggers automatic organization token exchange.
     */
    targetOrganizationId?: string;
  };

  /**
   * Optional organization handle for the Organization in ThunderID.
   * This is used to identify the organization in the ThunderID identity server in cases like Branding, etc.
   * If not provided, the framework layer will try to use the `baseUrl` to determine the organization handle.
   * @remarks This is mandatory if a custom domain is configured for the ThunderID organization.
   */
  organizationHandle?: string | undefined;

  /**
   * The scopes to request during authentication.
   * Accepts either a space-separated string or an array of strings.
   *
   * These define what access the token should grant (e.g., openid, profile, email).
   * If not provided, defaults to `["openid"]`.
   *
   * @example
   * scopes: "openid profile email"
   * @example
   * scopes: ["openid", "profile", "email"]
   */
  scopes?: string | string[] | undefined;

  /**
   * Optional additional parameters to be sent in the authorize request.
   * @see {@link SignInOptions} for more details.
   */
  signInOptions?: SignInOptions;

  /**
   * Optional URL to redirect the user to sign-in.
   * By default, this will be the sign-in page of ThunderID.
   * If you want to use a custom sign-in page, you can provide the URL here and use the `SignIn` component to render it.
   */
  signInUrl?: string | undefined;

  /**
   * Optional additional parameters to be sent in the sign-out request.
   * @see {@link SignOutOptions} for more details.
   */
  signOutOptions?: SignOutOptions;

  /**
   * Optional additional parameters to be sent in the sign-up request.
   * @see {@link SignUpOptions} for more details.
   */
  signUpOptions?: SignUpOptions;

  /**
   * Optional URL to redirect the user to sign-up.
   * By default, this will be the sign-up page of ThunderID.
   * If you want to use a custom sign-up page, you can provide the URL here
   * and use the `SignUp` component to render it.
   */
  signUpUrl?: string | undefined;

  /**
   * Storage mechanism to use for storing tokens and session data.
   * The values should be defined at the framework layer.
   */
  storage?: T;

  /**
   * Organization unit behavior, such as what happens after a switch to another unit.
   * @example
   * organizationUnits: {switch: {afterSwitchUrl: '/'}}
   */
  organizationUnits?: OrganizationUnitsConfig;

  /**
   * Behaviour around the ThunderID server's SSO session.
   *
   * @remarks Browser SDKs only. The session is checked with a `prompt=none` request in a hidden
   * iframe, so it can only be found when the application and ThunderID are on the same site and the
   * browser sends ThunderID's session cookie into the iframe.
   * @example
   * session: {silentSignIn: {beforeRedirect: true}}
   */
  session?: SessionConfig;

  /**
   * Telemetry: what people do in the app (page views, API events, auth events and links that leave
   * the app), reported to an endpoint the deployment configures. Off until `telemetry.endpoint` is set.
   *
   * @remarks Browser SDKs only.
   * @example
   * telemetry: {endpoint: '/telemetry/v1/logs'}
   */
  telemetry?: TelemetryConfig;

  /**
   * Configuration for token lifecycle management.
   */
  tokenLifecycle?: {
    /**
     * Configuration for refresh token behavior.
     */
    refreshToken?: {
      /**
       * Whether to automatically refresh the access token periodically before it expires.
       */
      autoRefresh?: boolean;
    };

    /**
     * Configuration for token revocation behavior.
     */
    revokeToken?: {
      /**
       * Whether `signOut()` revokes the access token at the OP's `revocation_endpoint` before
       * clearing the local session and completing sign out.
       *
       * Disabled by default. Set to `true` to enable. Revocation is best-effort: if it fails (no
       * `revocation_endpoint` advertised, network error, non-200 response), sign out still
       * proceeds unaffected, continuing according to `rpInitiatedLogout`.
       *
       * @default false
       */
      revokeOnSignOut?: boolean;
    };
  };

  /**
   * Configuration for the token endpoint request.
   */
  tokenRequest?: {
    /**
     * OAuth 2.0 client authentication method used at the token endpoint.
     * Maps to `token_endpoint_auth_method` in OIDC Discovery.
     *
     * - `client_secret_basic` — Credentials in the `Authorization: Basic` header.
     * - `client_secret_post` — Credentials in the POST body.
     * - `none` — No client authentication (public clients).
     *
     * When omitted the SDK applies its platform-based default:
     * ThunderIDV2 → `client_secret_basic`; all others → `client_secret_post`.
     */
    authMethod?: TokenEndpointAuthMethod;
    /**
     * Optional additional parameters to be sent in the token request body.
     * Appended to the token endpoint POST body alongside the standard OAuth parameters.
     *
     * @example
     * params: { resource: "https://api.example.com", audience: "my-api" }
     */
    params?: Record<string, unknown>;
  };

  /**
   * Token validation configuration.
   * This allows you to configure how the SDK validates tokens received from the authorization server.
   * It includes options for ID token validation, such as whether to validate the token,
   * whether to validate the issuer, and the allowed clock tolerance for token validation.
   * If not provided, the SDK will use default validation settings.
   */
  tokenValidation?: {
    /**
     * ID token validation config.
     */
    idToken?: {
      /**
       * Allowed leeway for ID tokens (in seconds).
       */
      clockTolerance?: number;
      /**
       * Whether to validate ID tokens.
       */
      validate?: boolean;
      /**
       * Whether to validate the issuer of ID tokens.
       */
      validateIssuer?: boolean;
    };
  };
}

export interface WithPreferences {
  /**
   * Preferences for customizing the ThunderID UI components
   */
  preferences?: Preferences;
}

export interface Extensions {
  /**
   * Extension configuration for flow component rendering.
   */
  components?: ComponentsExtensions;
}

export interface WithExtensions {
  /**
   * Extensions for customizing SDK behavior at defined integration points.
   */
  extensions?: Extensions;
}

export type Config<T = unknown> = BaseConfig<T>;

export interface ThemePreferences {
  /**
   * The text direction for the UI.
   * @default 'ltr'
   */
  direction?: 'ltr' | 'rtl';
  /**
   * The theme mode to use. Defaults to 'system'.
   */
  mode?: ThemeMode;
  /**
   * Theme overrides to customize the default theme
   */
  overrides?: RecursivePartial<ThemeConfig>;
}

/**
 * The storage strategy to use for persisting the user's language selection.
 *
 * - `'cookie'`       — persists in `document.cookie` as a domain cookie (default).
 *                      Useful for cross-subdomain scenarios where the auth portal and
 *                      the application share a root domain.
 * - `'localStorage'` — persists in `window.localStorage`.
 * - `'none'`         — no persistence; the resolved language is held in React state only.
 */
export type I18nStorageStrategy = 'cookie' | 'localStorage' | 'none';

export interface I18nPreferences {
  /**
   * Custom translations to override default ones.
   */
  bundles?: Record<string, I18nBundle>;
  /**
   * The domain to use when setting the language cookie.
   * Only applies when `storageStrategy` is `'cookie'`.
   * Defaults to the root domain derived from `window.location.hostname`
   * (e.g. `'app.example.com'` → `'example.com'`).
   * Override this for eTLD+1 domains like `.co.uk` or custom cookie scoping.
   */
  cookieDomain?: string;
  /**
   * The fallback language to use if translations are not available in the specified language.
   * Defaults to 'en-US'.
   */
  fallbackLanguage?: string;
  /**
   * The language to use for translations.
   * When set, acts as a hard override and bypasses all other detection sources
   * (URL param, stored preference, browser language).
   */
  language?: string;
  /**
   * The key used when reading/writing the language to the chosen storage.
   * For `localStorage` this is the key name; for `cookie` this is the cookie name.
   * @default 'thunderid-i18n-language'
   */
  storageKey?: string;
  /**
   * The storage strategy to use for persisting the user's language selection.
   * @default 'cookie'
   */
  storageStrategy?: I18nStorageStrategy;
  /**
   * The URL query-parameter name to inspect for a language override.
   * Set to `false` to disable URL-parameter detection entirely.
   * When a URL param is detected its value is immediately persisted to storage.
   * @default 'lang'
   * @example
   * // With urlParam: 'locale', the URL ?locale=fr-FR will select French.
   * // With urlParam: false, URL parameters are ignored.
   */
  urlParam?: string | false;
}

export interface UserPreferences {
  /**
   * Whether to automatically fetch the user profile from the `/users/me` endpoint after sign-in.
   * When enabled, the SDK merges the server-backed profile with the ID token claims.
   * When set to false, the SDK resolves attributes only from the OIDC ID token and the
   * profile UI should be treated as read-only.
   * @default true
   * @remarks Disabling this avoids the `/users/me` request, but only the claims present
   * in the ID token will be available (e.g. sub, email, name).
   */
  fetchUserProfile?: boolean;
}

export interface Preferences {
  /**
   * Internationalization preferences for the ThunderID UI components
   */
  i18n?: I18nPreferences;
  /**
   * Whether to resolve the theme from the Flow Meta API (GET /flow/meta).
   */
  resolveFromMeta?: boolean;
  /**
   * Theme preferences for the ThunderID UI components
   */
  theme?: ThemePreferences;
  /**
   * User profile preferences for controlling user data fetching behavior.
   * TEMPORARY CONFIG
   */
  user?: UserPreferences;
}

/**
 * Full client configuration type, combining all base options with an optional
 * framework-specific extension type `T`.
 *
 * @typeParam T - Optional extension type for framework-specific config fields.
 */
export type AuthClientConfig<T = unknown> = Config<T>;

/**
 * Alias for the strict (non-extended) client configuration.
 * Equivalent to `Config` with no extension type.
 */
export type StrictAuthClientConfig = Config;

/**
 * Alias for the default client configuration fields.
 * Equivalent to `Config` with no extension type.
 */
export type DefaultAuthClientConfig = Config;

/**
 * Config variant for clients that discover endpoints via the well-known document.
 * The `endpoints.wellKnown` field specifies the discovery URL.
 */
export type WellKnownAuthClientConfig = Config & {endpoints?: {wellKnown?: string}};

/**
 * Config variant for clients that derive endpoints from a `baseUrl`.
 */
export type BaseURLAuthClientConfig = Config & {baseUrl: string};

/**
 * Config variant for clients that specify OIDC endpoints explicitly.
 */
export type ExplicitAuthClientConfig = Config & {endpoints: Partial<OIDCEndpoints>};
