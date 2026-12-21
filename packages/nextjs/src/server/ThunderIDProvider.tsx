// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {
  ThunderIDRuntimeError,
  AttributeSchema,
  SelfFlows,
  FlowMetadataResponse,
  FlowMetaType,
  IdToken,
  User,
  UserProfile,
  getFlowMeta,
  extractUserClaimsFromIdToken,
  isFlowMetaUnavailableError,
  resolveResourceEndpoint,
} from '@thunderid/node';
import type {Storage, StorageConfig} from '@thunderid/node';
import {ThunderIDProviderProps} from '@thunderid/react';
import {unstable_rethrow} from 'next/navigation';
import {FC, PropsWithChildren, ReactElement, Suspense} from 'react';
import getUserAction from './actions/account/getUserAction';
import getUserProfileAction from './actions/account/getUserProfileAction';
import getUserSchemaAction from './actions/account/getUserSchemaAction';
import updateUserProfileAction from './actions/account/updateUserProfileAction';
import handleOAuthCallbackAction from './actions/auth/handleOAuthCallbackAction';
import signInAction from './actions/auth/signInAction';
import signOutAction from './actions/auth/signOutAction';
import signUpAction from './actions/auth/signUpAction';
import clearSession from './actions/clearSession';
import getSessionId from './actions/getSessionId';
import getSessionPayload from './actions/getSessionPayload';
import isSignedIn from './actions/isSignedIn';
import refreshToken from './actions/refreshToken';
import getClient from './getClient';
import ThunderIDClientProvider from '../client/contexts/ThunderID/ThunderIDProvider.js';
import {ThunderIDNextConfig} from '../models/config';
import logger from '../utils/logger';
import {pickManagementEndpoints} from '../utils/managementCollections';
import {SessionTokenPayload} from '../utils/SessionManager';

/**
 * Props interface of {@link ThunderIDServerProvider}
 */
export type ThunderIDServerProviderProps = Partial<Omit<ThunderIDProviderProps, 'storage'>> & {
  clientSecret?: string;
  /**
   * Session cookie lifetime in seconds. Determines how long the session cookie
   * remains valid in the browser after sign-in.
   *
   * Resolution order (first defined value wins):
   *   1. This prop — set here when mounting the provider.
   *   2. `THUNDERID_SESSION_COOKIE_EXPIRY_TIME` environment variable.
   *   3. Built-in default of 86400 seconds (24 hours).
   *
   * @example
   * // 8-hour session cookie
   * <ThunderIDServerProvider sessionCookieExpiryTime={28800} ... />
   */
  sessionCookieExpiryTime?: number;
  /**
   * Where sessions are kept, such as Redis through `createRedisStorage()`. The session cookie then carries only a
   * sealed reference to the session. Pass the same storage to `thunderIDProxy()`. It stays on the server: it is
   * not handed to client components. One `Storage`, or a storage for each kind of data.
   *
   * @example
   * <ThunderIDServerProvider storage={createRedisStorage(redis)} ... />
   */
  storage?: Storage | StorageConfig;
};

const ThunderIDServerProviderContent: FC<PropsWithChildren<ThunderIDServerProviderProps>> = async ({
  children,
  afterSignInUrl,
  afterSignOutUrl,
  ..._config
}: PropsWithChildren<ThunderIDServerProviderProps>): Promise<ReactElement> => {
  const thunderIDClient = getClient();
  let config: Partial<ThunderIDNextConfig> = {};

  try {
    await thunderIDClient.initialize(_config as ThunderIDNextConfig);

    logger.debug('[ThunderIDServerProvider] ThunderID client initialized successfully.');

    config = await thunderIDClient.getConfiguration();
  } catch (error) {
    unstable_rethrow(error);

    logger.error('[ThunderIDServerProvider] Failed to initialize ThunderID client:', error?.toString());

    throw new ThunderIDRuntimeError(
      `Failed to initialize ThunderID client: ${error?.toString()}`,
      'next-ConfigurationError-001',
      'next',
      'An error occurred while initializing the ThunderID client. Please check your configuration.',
    );
  }

  if (!thunderIDClient.isInitialized) {
    return <></>;
  }

  // Fetch flow metadata (design config + i18n bundle) server-side so `FlowMetaProvider` can seed
  // its state and skip a redundant client-side fetch — avoiding a flash of untranslated i18n keys
  // (e.g. raw `signin.forms.credentials.title`) while embedded flow components first render.
  let flowMeta: FlowMetadataResponse | null = null;
  try {
    flowMeta = await getFlowMeta({
      baseUrl: config?.baseUrl,
      url: resolveResourceEndpoint('flowMeta', config),
      ...(config?.applicationId ? {id: config.applicationId, type: FlowMetaType.App} : {}),
    });
  } catch (error) {
    // A server without a flow metadata endpoint (an OpenID Connect provider other than ThunderID) is expected, and
    // `getFlowMetaAction` already warns about it once, so it is only noted at debug level here.
    if (isFlowMetaUnavailableError(error)) {
      logger.debug('[ThunderIDServerProvider] The server has no flow metadata endpoint:', error?.toString());
    } else {
      logger.warn('[ThunderIDServerProvider] Failed to fetch flow metadata:', error?.toString());
    }
  }

  // Try to get session information from JWT first, then fall back to legacy
  const sessionPayload: SessionTokenPayload | undefined = await getSessionPayload();
  const sessionId: string = sessionPayload?.sessionId || (await getSessionId()) || '';
  const signedIn: boolean = await isSignedIn(sessionId);

  let user: User = {};
  let userProfile: UserProfile = {
    flattenedProfile: {},
    profile: {},
  };
  let userSchema: Record<string, AttributeSchema> | null = null;
  let selfFlows: SelfFlows | null = null;

  const resolvedPreferences = {
    ...config?.preferences,
    ..._config.preferences,
    user: {
      ...config?.preferences?.user,
      ..._config.preferences?.user,
    },
  };

  if (signedIn) {
    let updatedBaseUrl: string | undefined = config?.baseUrl;

    if (sessionPayload?.organizationId) {
      updatedBaseUrl = `${config?.baseUrl}/o`;
      config = {...config, baseUrl: updatedBaseUrl};
    } else if (sessionId) {
      try {
        const idToken: IdToken = await thunderIDClient.getDecodedIdToken(sessionId);
        if (idToken?.['user_org']) {
          updatedBaseUrl = `${config?.baseUrl}/o`;
          config = {...config, baseUrl: updatedBaseUrl};
        }
      } catch {
        // Continue without organization info
      }
    }

    // Check if user profile fetching is enabled (default: true)
    const shouldFetchUserProfile: boolean = resolvedPreferences?.user?.fetchUserProfile !== false;

    if (shouldFetchUserProfile) {
      try {
        const userResponse: {
          data: {user: User | null};
          error: string | null;
          success: boolean;
        } = await getUserAction(sessionId);
        const userProfileResponse: {
          data: {userProfile: UserProfile};
          error: string | null;
          success: boolean;
        } = await getUserProfileAction(sessionId);
        const userSchemaResponse: {
          data: {selfFlows: SelfFlows | null; userSchema: Record<string, AttributeSchema> | null};
          error: string | null;
          success: boolean;
        } = await getUserSchemaAction(sessionId);

        user = userResponse.data?.user || {};
        userProfile = userProfileResponse.data?.userProfile ?? userProfile;
        userSchema = userSchemaResponse.data?.userSchema ?? null;
        selfFlows = userSchemaResponse.data?.selfFlows ?? null;
      } catch (error) {
        logger.warn('[ThunderIDServerProvider] Failed to fetch user profile from /users/me:', error?.toString());
      }
    } else {
      try {
        const decodedIdToken: IdToken = await thunderIDClient.getDecodedIdToken(sessionId);
        const claims = extractUserClaimsFromIdToken(decodedIdToken);
        user = claims;
        userProfile = {
          flattenedProfile: claims,
          profile: claims,
        };
      } catch (error) {
        logger.warn('[ThunderIDServerProvider] Failed to extract user claims from ID token:', error?.toString());
      }
    }
  }

  return (
    <ThunderIDClientProvider
      organizationHandle={config?.organizationHandle}
      applicationId={config?.applicationId}
      baseUrl={config?.baseUrl}
      endpoints={pickManagementEndpoints(config?.endpoints)}
      initialMeta={flowMeta}
      signIn={signInAction}
      clearSession={clearSession}
      refreshToken={refreshToken}
      signOut={signOutAction}
      signUp={signUpAction}
      handleOAuthCallback={handleOAuthCallbackAction}
      signInUrl={config?.signInUrl}
      signUpUrl={config?.signUpUrl}
      preferences={resolvedPreferences}
      clientId={config?.clientId}
      user={user}
      userProfile={userProfile}
      userSchema={userSchema}
      selfFlows={selfFlows}
      updateProfile={updateUserProfileAction}
      isSignedIn={signedIn}
    >
      {children}
    </ThunderIDClientProvider>
  );
};

/**
 * Server-side provider component for ThunderID authentication.
 * Wraps the client-side provider and handles server-side authentication logic.
 * Uses the singleton ThunderIDNextClient instance for consistent authentication state.
 *
 * The provider reads the session cookie and fetches the provider configuration while it renders. With
 * `cacheComponents` on, Next.js requires that work to sit inside a `Suspense` boundary, so the provider
 * adds one itself. Without `cacheComponents` it renders as before, with no boundary.
 *
 * @param props - Props injected into the component.
 *
 * @example
 * ```tsx
 * <ThunderIDServerProvider config={thunderidConfig}>
 *   <YourApp />
 * </ThunderIDServerProvider>
 * ```
 *
 * @returns ThunderIDServerProvider component.
 */
const ThunderIDServerProvider: FC<PropsWithChildren<ThunderIDServerProviderProps>> = async (
  props: PropsWithChildren<ThunderIDServerProviderProps>,
): Promise<ReactElement> => {
  if (!process.env['__NEXT_CACHE_COMPONENTS']) {
    return ThunderIDServerProviderContent(props) as Promise<ReactElement>;
  }

  return (
    <Suspense>
      <ThunderIDServerProviderContent {...props} />
    </Suspense>
  );
};

export default ThunderIDServerProvider;
