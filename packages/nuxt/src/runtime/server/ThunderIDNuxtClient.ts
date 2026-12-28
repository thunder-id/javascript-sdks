// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  ThunderIDNodeClient,
  ThunderIDRuntimeError,
  executeEmbeddedSignInFlow,
  extractUserClaimsFromIdToken,
  generateFlattenedUserProfile,
  getAccessibleOrganizationUnits,
  getUsersMe,
  getUsersMeMeta,
  isEmpty,
  resolveResourceEndpoint,
  updateMeCredentials,
  updateMeProfile,
  type AccessibleOrganizationUnitList,
  type AccessibleOrganizationUnitsOptions,
  type AttributeSchema,
  type AuthClientConfig,
  type IdToken,
  type Storage,
  type TokenExchangeRequestConfig,
  type TokenResponse,
  type User,
  type UserProfile,
  type UsersMeMetaResponse,
  type UpdateMeProfileConfig,
  type ExtendedAuthorizeRequestUrlParams,
  type SignUpOptions,
} from '@thunderid/node';
import type {ThunderIDNuxtConfig, ThunderIDSessionPayload} from '../types';

// `baseUrl` is optional in the module options, but the server only initializes the client once it has one.
// `storage` names Nitro storage mounts here; the server plugin turns them into the client's storage.
type ThunderIDNuxtClientConfig = Omit<ThunderIDNuxtConfig, 'storage'> & Pick<AuthClientConfig, 'baseUrl'>;

class ThunderIDNuxtClient extends ThunderIDNodeClient<ThunderIDNuxtClientConfig> {
  private static instance: ThunderIDNuxtClient;

  public isInitialized = false;

  private constructor() {
    super();
  }

  public static getInstance(): ThunderIDNuxtClient {
    if (!ThunderIDNuxtClient.instance) {
      ThunderIDNuxtClient.instance = new ThunderIDNuxtClient();
    }
    return ThunderIDNuxtClient.instance;
  }

  override async initialize(config: ThunderIDNuxtConfig, storage?: Storage): Promise<boolean> {
    if (this.isInitialized) {
      return true;
    }

    const authConfig: AuthClientConfig<ThunderIDNuxtConfig> = {
      afterSignInUrl: config.afterSignInUrl!,
      afterSignOutUrl: config.afterSignOutUrl || '/',
      // Forwarded so the client's keys share the namespace of its storage when it has no client id.
      applicationId: config.applicationId,
      authorizationDetails: config.authorizationDetails,
      baseUrl: config.baseUrl!,
      clientId: config.clientId!,
      clientSecret: config.clientSecret || undefined,
      enablePKCE: true,
      endpoints: config.endpoints,
      flowSecret: config.flowSecret || undefined,
      scopes: config.scopes || ['openid', 'profile'],
      tokenRequest: config.tokenRequest,
      // Forwarded so the client's keys share the namespace of its storage.
      vendor: config.vendor,
    } as AuthClientConfig<ThunderIDNuxtConfig>;

    const result: boolean = await super.initialize(authConfig as unknown as ThunderIDNuxtClientConfig, storage);
    this.isInitialized = true;
    return result;
  }

  override async reInitialize(config: Partial<ThunderIDNuxtConfig>): Promise<boolean> {
    await super.reInitialize(config as any);
    return true;
  }

  async rehydrateSessionFromPayload(session: ThunderIDSessionPayload): Promise<void> {
    if (!this.isInitialized || !session?.sessionId || !session?.accessToken) {
      return;
    }

    const storageManager: any = this.getStorageManager();
    const iatSeconds: number = typeof session.iat === 'number' ? session.iat : Math.floor(Date.now() / 1000);
    const expiresInSeconds: number =
      typeof session.accessTokenExpiresAt === 'number' ? Math.max(0, session.accessTokenExpiresAt - iatSeconds) : 3600;

    await storageManager.setSessionData(
      {
        access_token: session.accessToken,
        created_at: iatSeconds * 1000,
        expires_in: String(expiresInSeconds || 3600),
        id_token: session.idToken ?? '',
        refresh_token: session.refreshToken ?? '',
        scope: session.scopes ?? '',
        token_type: 'Bearer',
      },
      session.sessionId,
    );
  }

  override async signIn(...args: any[]): Promise<any> {
    const arg0: unknown = args[0];

    // An embedded (app-native) sign-in flow payload initiates or continues a `POST /flow/execute`
    // step (identified by `applicationId` for a new flow or `executionId` to continue one). This
    // is distinct from the OAuth authorization_code exchange handled below, which is used once a
    // redirect-preceded flow completes and returns an authorization code.
    const isEmbeddedFlowPayload: boolean =
      typeof arg0 === 'object' &&
      arg0 !== null &&
      !isEmpty(arg0 as Record<string, unknown>) &&
      ('executionId' in (arg0 as object) || 'applicationId' in (arg0 as object));

    if (isEmbeddedFlowPayload) {
      const configData: ThunderIDNuxtConfig = (await this.getStorageManager().getConfigData()) as ThunderIDNuxtConfig;

      // The flow endpoint and the Flow Secret come only from the configuration. A per-call override would let an
      // app that forwards browser input here send the secret to a host the caller picks. A redirect is not
      // followed for the same reason.
      return executeEmbeddedSignInFlow({
        baseUrl: configData?.baseUrl,
        flowSecret: configData?.flowSecret,
        payload: arg0,
        redirect: 'manual',
        url: resolveResourceEndpoint('flowExecute', configData),
      });
    }

    if (typeof arg0 === 'object' && arg0 !== null && ('code' in arg0 || 'state' in arg0)) {
      const payload: {code?: unknown; state?: unknown} = arg0 as {code?: unknown; state?: unknown};
      const code: string | undefined = typeof payload.code === 'string' ? payload.code : undefined;
      const state: string | undefined = typeof payload.state === 'string' ? payload.state : undefined;
      const extraParams: Record<string, string | boolean> = {};

      if (code) extraParams.code = code;
      if (state) extraParams.state = state;

      return super.signIn(args[3], args[2], code, state, extraParams);
    }

    return super.signIn(args[0], args[1], args[2], args[3], args[4]);
  }

  override async signUp(_options?: SignUpOptions): Promise<void> {
    return undefined;
  }

  public async getAuthorizeRequestUrl(
    customParams: ExtendedAuthorizeRequestUrlParams,
    userId?: string,
  ): Promise<string> {
    return this.getSignInUrl(customParams, userId);
  }

  /**
   * Returns the URL to send the browser to on sign-out: the end-session URL, which ends the server's single
   * sign-on session and returns to afterSignOutUrl, or afterSignOutUrl itself when there is no session or the
   * server publishes no end-session endpoint.
   */
  override async signOut(...args: any[]): Promise<string> {
    const configData: any = await this.getStorageManager().getConfigData();
    const afterSignOutUrl: string =
      (configData?.afterSignOutUrl as string) || (configData?.afterSignInUrl as string) || '/';
    const sessionId: string | undefined = typeof args[0] === 'string' ? args[0] : undefined;

    if (!sessionId) {
      return afterSignOutUrl;
    }

    try {
      // Carries the ID token as id_token_hint, so the server signs the user out without asking them to confirm.
      return await super.signOut(sessionId);
    } catch {
      // The server publishes no end-session endpoint, or its metadata cannot be read: return to the app.
      return afterSignOutUrl;
    }
  }

  override async getUser(sessionId?: string): Promise<User> {
    try {
      const configData: AuthClientConfig<ThunderIDNuxtConfig> = await this.getStorageManager().getConfigData();
      const baseUrl: string | undefined = configData?.baseUrl;

      const profile: User = await getUsersMe({
        baseUrl,
        url: resolveResourceEndpoint('usersMe', configData),
        headers: {
          Authorization: `Bearer ${await this.getAccessToken(sessionId)}`,
        },
        redirect: 'manual',
      });

      return profile;
    } catch (error) {
      return await super.getUser(sessionId);
    }
  }

  override getAccessToken(sessionId?: string): Promise<string> {
    return super.getAccessToken(sessionId);
  }

  /**
   * Lists the organization units the session's user can access (`/users/me/ous`), with the session's
   * access token. The token stays on the server.
   */
  public async getAccessibleOrganizationUnits(
    options: AccessibleOrganizationUnitsOptions,
    sessionId: string,
  ): Promise<AccessibleOrganizationUnitList> {
    const configData: ThunderIDNuxtClientConfig = await this.getConfiguration();

    return getAccessibleOrganizationUnits({
      ...options,
      baseUrl: configData?.baseUrl,
      headers: {
        Authorization: `Bearer ${await this.getAccessToken(sessionId)}`,
      },
      redirect: 'manual',
      url: resolveResourceEndpoint('usersMeOrganizationUnits', configData),
    });
  }

  /**
   * Where the session user's own requests to a `/users/me` collection go, such as their personal agents or their
   * sessions, with the session's access token. The token stays on the server.
   */
  public async getMeRequestConfig(
    sessionId: string,
    endpoint: 'usersMeAgents' | 'usersMeSessions',
  ): Promise<{
    baseUrl: string | undefined;
    headers: Record<string, string>;
    redirect: 'manual';
    url: string | undefined;
  }> {
    const configData: ThunderIDNuxtClientConfig = await this.getConfiguration();

    return {
      baseUrl: configData?.baseUrl,
      headers: {
        Authorization: `Bearer ${await this.getAccessToken(sessionId)}`,
      },
      redirect: 'manual',
      url: resolveResourceEndpoint(endpoint, configData),
    };
  }

  override getDecodedIdToken(sessionId?: string, idToken?: string): Promise<IdToken> {
    return super.getDecodedIdToken(sessionId, idToken);
  }

  override isSignedIn(sessionId?: string): Promise<boolean> {
    return super.isSignedIn(sessionId);
  }

  override exchangeToken(config: TokenExchangeRequestConfig, sessionId?: string): Promise<TokenResponse | Response> {
    return super.exchangeToken(config, sessionId) as unknown as Promise<TokenResponse | Response>;
  }

  override async getUserProfile(sessionId?: string): Promise<UserProfile> {
    try {
      const configData: AuthClientConfig<ThunderIDNuxtConfig> = await this.getStorageManager().getConfigData();
      const baseUrl: string | undefined = configData?.baseUrl;

      const profile: User = await getUsersMe({
        baseUrl,
        url: resolveResourceEndpoint('usersMe', configData),
        headers: {
          Authorization: `Bearer ${await this.getAccessToken(sessionId)}`,
        },
        redirect: 'manual',
      });

      return {
        flattenedProfile: generateFlattenedUserProfile(profile),
        profile,
      };
    } catch (error) {
      const claims = extractUserClaimsFromIdToken(await super.getDecodedIdToken(sessionId));
      return {
        flattenedProfile: claims,
        profile: claims,
      };
    }
  }

  override async updateUserProfile(config: UpdateMeProfileConfig, sessionId?: string): Promise<User> {
    try {
      const configData: AuthClientConfig<ThunderIDNuxtConfig> = await this.getStorageManager().getConfigData();
      const baseUrl: string | undefined = configData?.baseUrl;

      return updateMeProfile({
        baseUrl,
        url: resolveResourceEndpoint('usersMe', configData),
        headers: {
          Authorization: `Bearer ${await this.getAccessToken(sessionId)}`,
        },
        redirect: 'manual',
        payload: (config as any)?.payload ?? config,
      });
    } catch (error) {
      throw new ThunderIDRuntimeError(
        `Failed to update user profile: ${error instanceof Error ? error.message : String(error)}`,
        'ThunderIDNuxtClient-UpdateProfileError-001',
        'nuxt',
        'An error occurred while updating the user profile. Please check your configuration and network connection.',
      );
    }
  }

  /**
   * Updates one or more of the signed-in user's credentials (e.g. `password`, or any other
   * attribute the user type schema declares `credential: true`).
   *
   * Deliberately does not catch and rewrap errors the way `updateUserProfile` does: the caller
   * (the `PATCH /api/auth/user/credentials` Nitro route) needs the real `ThunderIDAPIError`
   * instance, status code included, to map a failure onto the right form field.
   */
  override async updateUserCredentials(payload: Record<string, string>, sessionId?: string): Promise<void> {
    const configData: AuthClientConfig<ThunderIDNuxtConfig> = await this.getStorageManager().getConfigData();
    const baseUrl: string | undefined = configData?.baseUrl;

    await updateMeCredentials({
      baseUrl,
      url: resolveResourceEndpoint('usersMeCredentials', configData),
      headers: {
        Authorization: `Bearer ${await this.getAccessToken(sessionId)}`,
      },
      redirect: 'manual',
      payload,
    });
  }

  async getUserSchema(sessionId?: string): Promise<Record<string, AttributeSchema> | null> {
    return (await this.getUserMeta(sessionId))?.schema ?? null;
  }

  /**
   * Reads `GET /users/me/meta` for the session: the user type schema and the self-service flow handles.
   *
   * @param sessionId - The session to read it for.
   * @returns The response; a failed request rejects.
   */
  async getUserMeta(sessionId?: string): Promise<UsersMeMetaResponse> {
    const configData: AuthClientConfig<ThunderIDNuxtConfig> = await this.getStorageManager().getConfigData();
    const baseUrl: string | undefined = configData?.baseUrl;

    return getUsersMeMeta({
      baseUrl,
      url: resolveResourceEndpoint('usersMeMeta', configData),
      headers: {
        Authorization: `Bearer ${await this.getAccessToken(sessionId)}`,
      },
      redirect: 'manual',
    });
  }

  public override getStorageManager(): any {
    return super.getStorageManager();
  }
}

export default ThunderIDNuxtClient;
