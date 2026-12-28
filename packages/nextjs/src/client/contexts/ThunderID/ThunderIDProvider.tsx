// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use client';

import {
  AttributeSchema,
  SelfFlows,
  EmbeddedFlowExecuteRequestConfig,
  FlowMetadataResponse,
  generateFlattenedUserProfile,
  UpdateMeProfileConfig,
  User,
  UserProfile,
  ThunderIDRuntimeError,
  deepMerge,
  getVendorPrefix,
  CurrentOrganizationUnit,
  ServerError,
  SwitchOrganizationUnitOptions,
  ThunderIDAPIError,
} from '@thunderid/node';
import {
  I18nProvider,
  FlowMetaProvider,
  FlowProvider,
  UserProvider,
  ThemeProvider,
  ThunderIDContext as ReactThunderIDContext,
  ThunderIDContextProps as ReactThunderIDContextProps,
  ThunderIDProviderProps,
  useCurrentProjectState,
} from '@thunderid/react';
import {ReadonlyURLSearchParams} from 'next/dist/client/components/navigation.react-server';
import {AppRouterInstance} from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {useRouter, useSearchParams} from 'next/navigation';
import {FC, PropsWithChildren, RefObject, useEffect, useMemo, useRef, useState} from 'react';
import ThunderIDContext, {ThunderIDContextProps} from './ThunderIDContext';
import getCurrentOrganizationUnitAction from '../../../server/actions/account/getCurrentOrganizationUnitAction';
import getUserAction from '../../../server/actions/account/getUserAction';
import getUserProfileAction from '../../../server/actions/account/getUserProfileAction';
import switchOrganizationUnitAction, {
  SwitchOrganizationUnitActionResult,
} from '../../../server/actions/auth/switchOrganizationUnitAction';
import getSessionId from '../../../server/actions/getSessionId';
import isOuSwitchCallback from '../../../server/actions/isOuSwitchCallback';
import {RefreshResult} from '../../../server/actions/refreshToken';
import logger from '../../../utils/logger';
import fetchFlowMetaFromServer from '../../fetchFlowMetaFromServer';
import fetchManagementFromServer from '../../fetchManagementFromServer';

/**
 * Props interface of {@link ThunderIDClientProvider}
 */
export type ThunderIDClientProviderProps = Partial<Omit<ThunderIDProviderProps, 'baseUrl' | 'clientId'>> &
  Pick<ThunderIDProviderProps, 'baseUrl' | 'clientId'> & {
    applicationId: ThunderIDContextProps['applicationId'];
    clearSession: () => Promise<void>;
    handleOAuthCallback: (
      code: string,
      state: string,
    ) => Promise<{error?: string; redirectUrl?: string; success: boolean}>;
    /**
     * Flow metadata fetched server-side ahead of time, seeding `FlowMetaProvider` so it can skip
     * its own initial client-side fetch (avoiding a flash of untranslated i18n keys).
     */
    initialMeta?: FlowMetadataResponse | null;
    isSignedIn: boolean;
    organizationHandle: ThunderIDContextProps['organizationHandle'];
    refreshToken: () => Promise<RefreshResult>;
    /**
     * Self-service flow handles from `/users/me/meta`, read server-side with the schema.
     */
    selfFlows?: SelfFlows | null;
    signIn: ThunderIDContextProps['signIn'];
    signOut: ThunderIDContextProps['signOut'];
    signUp: ThunderIDContextProps['signUp'];
    updateProfile: (
      requestConfig: UpdateMeProfileConfig,
      sessionId?: string,
    ) => Promise<{data: {user: User}; error: string; success: boolean}>;
    user: User | null;
    userProfile: UserProfile;
    userSchema?: Record<string, AttributeSchema> | null;
  };

const ThunderIDClientProvider: FC<PropsWithChildren<ThunderIDClientProviderProps>> = ({
  baseUrl,
  children,
  endpoints,
  signIn,
  clearSession,
  refreshToken,
  signOut,
  signUp,
  handleOAuthCallback,
  preferences: preferencesProp,
  isSignedIn,
  signInUrl,
  signUpUrl,
  user: _user,
  userProfile: _userProfile,
  userSchema: _userSchema = null,
  selfFlows: _selfFlows = null,
  updateProfile,
  applicationId,
  organizationHandle,
  scopes,
  vendor,
  initialMeta = null,
}: PropsWithChildren<ThunderIDClientProviderProps>) => {
  // Preferences given to `reInitialize`, applied on top of the `preferences` prop.
  const [preferencesOverride, setPreferencesOverride] =
    useState<ThunderIDClientProviderProps['preferences']>(undefined);
  const preferences: ThunderIDClientProviderProps['preferences'] = useMemo(
    () => (preferencesOverride ? deepMerge(preferencesProp ?? {}, preferencesOverride) : preferencesProp),
    [preferencesProp, preferencesOverride],
  );
  const reRenderCheckRef: RefObject<boolean> = useRef(false);
  const router: AppRouterInstance = useRouter();
  const searchParams: ReadonlyURLSearchParams = useSearchParams();
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [user, setUser] = useState<User | null>(_user);
  const [userProfile, setUserProfile] = useState<UserProfile>(_userProfile);
  const [userSchema, setUserSchema] = useState<Record<string, AttributeSchema> | null>(_userSchema);
  const [selfFlows, setSelfFlows] = useState<SelfFlows | null>(_selfFlows);

  useEffect(() => {
    setUserProfile(_userProfile);
  }, [_userProfile]);

  useEffect(() => {
    setUserSchema(_userSchema);
  }, [_userSchema]);

  useEffect(() => {
    setSelfFlows(_selfFlows);
  }, [_selfFlows]);

  useEffect(() => {
    setUser(_user);
  }, [_user]);

  // Handle OAuth callback automatically
  useEffect(() => {
    // React 18.x Strict.Mode has a new check for `Ensuring reusable state` to facilitate an upcoming react feature.
    // https://reactjs.org/docs/strict-mode.html#ensuring-reusable-state
    // This will remount all the useEffects to ensure that there are no unexpected side effects.
    // When react remounts the signIn hook of the AuthProvider, it will cause a race condition. Hence, we have to
    // prevent the re-render of this hook as suggested in the following discussion.
    // https://github.com/reactwg/react-18/discussions/18#discussioncomment-795623
    if (reRenderCheckRef.current) {
      return;
    }

    reRenderCheckRef.current = true;

    (async (): Promise<void> => {
      try {
        const code: string | null = searchParams.get('code');
        const state: string | null = searchParams.get('state');
        const error: string | null = searchParams.get('error');

        // A callback that arrives while signed in is redeemed only when it completes a switch to another
        // organization unit that this session started, which replaces the session. A stale or injected
        // callback, or one that reports an error, leaves the session as it is.
        if (isSignedIn && (!code || !state || !(await isOuSwitchCallback(state)))) {
          return;
        }

        // Check for OAuth errors first
        if (error) {
          logger.error('[ThunderIDClientProvider] An error was received for the initiated sign-in request.');

          return;
        }

        // Handle OAuth callback if code and state are present
        if (code && state) {
          setIsLoading(true);

          const result: {error?: string; redirectUrl?: string; success: boolean} = await handleOAuthCallback(
            code,
            state,
          );

          if (result.success) {
            // Redirect to the success URL
            if (result.redirectUrl) {
              router.push(result.redirectUrl);
            } else {
              // Refresh the page to update authentication state
              window.location.reload();
            }
          } else {
            logger.error(
              `[ThunderIDClientProvider] An error occurred while signing in: ${result.error || 'Authentication failed'}`,
            );
          }
        }
      } catch (error) {
        logger.error('[ThunderIDClientProvider] Failed to handle OAuth callback:', error);
      }
    })();
  }, []);

  useEffect(() => {
    // Set loading to false when server has resolved authentication state
    setIsLoading(false);
  }, [isSignedIn, user]);

  const [currentOrganizationUnit, setCurrentOrganizationUnit] = useState<CurrentOrganizationUnit | null>(null);
  // The current project is client-side context for the management UI, kept in the browser like the
  // React SDK's: it changes no session, cookie or token.
  const {currentProject, setCurrentProject} = useCurrentProjectState(getVendorPrefix(vendor));

  useEffect(() => {
    if (!isSignedIn) {
      setCurrentOrganizationUnit(null);

      return;
    }

    getCurrentOrganizationUnitAction()
      .then(setCurrentOrganizationUnit)
      .catch(() => setCurrentOrganizationUnit(null));
  }, [isSignedIn, user]);

  /**
   * Signs in again bounded to another organization unit through a server action. Redirect mode sends the
   * browser to the unit's authorization endpoint and resolves with `undefined`; embedded mode replaces
   * the session in place and resolves with the refreshed user. A failure keeps the previous session and
   * rejects with an error whose code is one of `OrganizationUnitSwitchErrorCodes`.
   */
  const handleSwitchOrganizationUnit = async (
    organizationUnitId: string,
    options?: SwitchOrganizationUnitOptions,
  ): Promise<User | undefined> => {
    const result: SwitchOrganizationUnitActionResult = await switchOrganizationUnitAction(organizationUnitId, {
      redirect: options?.redirect,
    });

    if (!result.success) {
      throw new ThunderIDAPIError(
        JSON.stringify({code: result.code, message: {defaultValue: 'Switching the organization unit failed'}}),
        result.code,
        'nextjs',
        result.statusCode,
      );
    }

    if (result.data.signInUrl) {
      // The authorization endpoint is on the identity server, so leave the app rather than route.
      window.location.href = result.data.signInUrl;

      return undefined;
    }

    const sessionId: string | undefined = await getSessionId();
    const refreshed: Awaited<ReturnType<typeof getUserAction>> | undefined = sessionId
      ? await getUserAction(sessionId)
      : undefined;
    const refreshedUser: User | null = refreshed?.data?.user ?? null;

    if (refreshedUser) {
      setUser(refreshedUser);
    }

    setCurrentOrganizationUnit(await getCurrentOrganizationUnitAction());
    router.refresh();

    return refreshedUser ?? undefined;
  };

  const handleSignIn = async (payload: any, request: EmbeddedFlowExecuteRequestConfig): Promise<any> => {
    if (!signIn) {
      throw new ThunderIDRuntimeError(
        '`signIn` function is not available.',
        'ThunderIDClientProvider-handleSignIn-RuntimeError-001',
        'nextjs',
      );
    }

    const result: any = await signIn(payload, request);

    // Redirect based flow URL is sent as `signInUrl` in the response.
    // Use window.location.href instead of router.push() — the OAuth authorization
    // endpoint is on an external server, and router.push() would send RSC fetch
    // headers that the identity provider doesn't understand, causing a CORS error.
    if (result?.data?.signInUrl) {
      window.location.href = result.data.signInUrl;

      return undefined;
    }

    // After the Embedded flow is successful, the URL to navigate next is sent as `afterSignInUrl` in the response.
    if (result?.data?.afterSignInUrl) {
      router.push(result.data.afterSignInUrl);

      return undefined;
    }

    if (result?.error) {
      // The server's error envelope, when there was one, keeps the server's error code, e.g. an expired flow
      // execution.
      const {serverError, statusCode} = result as {serverError?: ServerError; statusCode?: number};
      if (serverError) {
        throw new ThunderIDAPIError(
          JSON.stringify(serverError),
          'ThunderIDClientProvider-handleSignIn-APIError-001',
          'nextjs',
          statusCode,
        );
      }
      throw new Error(result.error);
    }

    return result?.data ?? result;
  };

  const handleSignUp = async (payload: any, request: EmbeddedFlowExecuteRequestConfig): Promise<any> => {
    if (!signUp) {
      throw new ThunderIDRuntimeError(
        '`signUp` function is not available.',
        'ThunderIDClientProvider-handleSignUp-RuntimeError-001',
        'nextjs',
      );
    }

    const result: any = await signUp(payload, request);

    // Redirect based flow URL is sent as `signUpUrl` in the response.
    if (result?.data?.signUpUrl) {
      router.push(result.data.signUpUrl);

      return undefined;
    }

    // After the Embedded flow is successful, the URL to navigate next is sent as `afterSignUpUrl` in the response.
    if (result?.data?.afterSignUpUrl) {
      router.push(result.data.afterSignUpUrl);

      return undefined;
    }

    if (result?.error) {
      throw new Error(result.error);
    }

    return result?.data ?? result;
  };

  const handleSignOut = async (): Promise<any> => {
    logger.debug('[ThunderIDClientProvider][handleSignOut] `handleSignOut` called.');

    try {
      const result: any = await signOut();

      // The sign-out URL carries the ID token as id_token_hint, so it stays out of the log.
      logger.debug('[ThunderIDClientProvider][handleSignOut] Sign out completed.', {success: result?.success});

      const signOutUrl: string | undefined = result?.data?.signOutUrl;

      if (signOutUrl) {
        // The end-session endpoint is on the ThunderID server, so leave the app with a full navigation, as
        // handleSignIn does for the authorization endpoint. A URL in the app itself stays a client navigation.
        if (new URL(signOutUrl, window.location.href).origin === window.location.origin) {
          router.push(signOutUrl);
        } else {
          window.location.href = signOutUrl;
        }

        return {location: signOutUrl, redirected: true};
      }

      if (result?.error) {
        logger.error(
          '[ThunderIDClientProvider][handleSignOut] Error result was returned during signing the user out with a button click:',
          result.error,
        );
      }

      return result?.data ?? result;
    } catch (error) {
      logger.error(
        '[ThunderIDClientProvider][handleSignOut] Error occurred during signing the user out with a button click:',
        error,
      );

      return undefined;
    }
  };

  const contextValue: ThunderIDContextProps = useMemo(
    () => ({
      applicationId,
      baseUrl,
      clearSession,
      currentOrganizationUnit,
      currentProject,
      getCurrentOrganizationUnit: getCurrentOrganizationUnitAction,
      isLoading,
      isSignedIn,
      organizationHandle,
      preferences,
      refreshToken,
      setCurrentProject,
      switchOrganizationUnit: handleSwitchOrganizationUnit,
      scopes,
      signIn: handleSignIn,
      signInUrl,
      signOut: handleSignOut,
      signUp: handleSignUp,
      signUpUrl,
      user,
    }),
    [
      baseUrl,
      user,
      isSignedIn,
      isLoading,
      signInUrl,
      signUpUrl,
      applicationId,
      organizationHandle,
      scopes,
      preferences,
      currentOrganizationUnit,
      currentProject,
      setCurrentProject,
    ],
  );

  const handleProfileUpdate = (payload: User): void => {
    setUser(payload);
    setUserProfile((prev: UserProfile) => ({
      ...prev,
      flattenedProfile: generateFlattenedUserProfile(payload),
      profile: payload,
    }));
  };

  /**
   * Re-reads `/users/me` through the server-held session, so a change made outside the profile API,
   * such as a recorded verification, shows.
   */
  const revalidateProfile = async (): Promise<void> => {
    if (preferences?.user?.fetchUserProfile === false) return;

    const result: Awaited<ReturnType<typeof getUserProfileAction>> = await getUserProfileAction(
      (await getSessionId()) ?? '',
    );

    if (result.success) {
      handleProfileUpdate(result.data.userProfile.profile);
    }
  };

  // Bridge into @thunderid/react's own ThunderIDContext. Internal react components rendered by
  // BaseSignIn/BaseSignUp — most notably FlowMetaProvider, which fetches `/flow/meta` and injects
  // its i18n bundle — call react's `useThunderID()` directly. Without this bridge they'd only see
  // react's context default (applicationId/baseUrl undefined, isInitialized false), so the meta
  // fetch would never fire and flow labels would render as untranslated i18n keys. Fields with no
  // nextjs equivalent (token/http helpers meant for direct browser API calls) are stubbed out,
  // since nextjs routes those operations through server actions instead.
  const unsupported = (name: string): (() => Promise<never>) => {
    return () =>
      Promise.reject(
        new ThunderIDRuntimeError(
          `\`${name}\` is not supported in @thunderid/nextjs.`,
          `ThunderIDClientProvider-${name}-NotSupportedError-001`,
          'nextjs',
        ),
      );
  };

  const reactContextValue: ReactThunderIDContextProps = useMemo(
    () => ({
      afterSignInUrl: undefined,
      applicationId,
      baseUrl,
      clearSession,
      clientId: undefined,
      currentOrganizationUnit,
      currentProject,
      discovery: {wellKnown: null},
      // Only the management collection overrides arrive here, so the admin hooks build the URLs the
      // management server action accepts.
      endpoints,
      exchangeToken: unsupported('exchangeToken'),
      getAccessToken: unsupported('getAccessToken'),
      getCurrentOrganizationUnit: getCurrentOrganizationUnitAction,
      getDecodedIdToken: unsupported('getDecodedIdToken'),
      // The Next.js useGrantedPermissions reads them through a server action instead.
      getGrantedPermissions: unsupported('getGrantedPermissions'),
      getIdToken: unsupported('getIdToken'),
      getStorageManager: () => Promise.resolve(null),
      http: {
        // The admin components and hooks send management requests through a server action that adds
        // the server-held access token, so the token never reaches the browser.
        fetcher: fetchManagementFromServer,
        request: unsupported('http.request'),
        requestAll: unsupported('http.requestAll'),
      },
      instanceId: 0,
      isInitialized: !isLoading,
      isLoading,
      isMetaLoading: false,
      isSignedIn,
      meta: initialMeta ?? null,
      organizationHandle,
      preferences,
      // Telemetry runs in the browser SDK; the Next.js SDK does not report yet.
      telemetry: {track: () => undefined, trackPageView: () => undefined},
      // The configuration lives on the server, so only preferences can change here. They are applied
      // on top of the `preferences` prop, and replace those of an earlier call.
      reInitialize: (config: Parameters<ReactThunderIDContextProps['reInitialize']>[0]): Promise<boolean> => {
        const {preferences: nextPreferences, ...rest} = config ?? {};

        if (Object.keys(rest).length > 0) {
          return unsupported('reInitialize')();
        }

        setPreferencesOverride(nextPreferences);

        return Promise.resolve(true);
      },
      recover: unsupported('recover'),
      resolveFlowTemplateLiterals: (text: string | undefined): string => text ?? '',
      scopes,
      setCurrentProject,
      signIn: handleSignIn,
      signInSilently: unsupported('signInSilently'),
      signInUrl,
      signOut: handleSignOut,
      signUp: handleSignUp,
      signUpUrl,
      switchOrganizationUnit: handleSwitchOrganizationUnit,
      user,
      userSchema,
      vendor: getVendorPrefix(vendor),
    }),
    [
      applicationId,
      baseUrl,
      clearSession,
      endpoints,
      isLoading,
      isSignedIn,
      organizationHandle,
      preferences,
      scopes,
      signInUrl,
      signUpUrl,
      user,
      userSchema,
      initialMeta,
      vendor,
      currentOrganizationUnit,
      currentProject,
      setCurrentProject,
    ],
  );

  return (
    <ThunderIDContext.Provider value={contextValue}>
      <ReactThunderIDContext.Provider value={reactContextValue}>
        <I18nProvider preferences={preferences?.i18n}>
          <FlowMetaProvider
            enabled={preferences?.resolveFromMeta !== false}
            initialMeta={initialMeta}
            fetchMeta={fetchFlowMetaFromServer}
          >
            <ThemeProvider theme={preferences?.theme?.overrides} mode={preferences?.theme?.mode}>
              <FlowProvider>
                <UserProvider
                  profile={userProfile}
                  userSchema={userSchema}
                  selfFlows={selfFlows}
                  onUpdateProfile={handleProfileUpdate}
                  revalidateProfile={revalidateProfile}
                  updateProfile={updateProfile}
                >
                  {children}
                </UserProvider>
              </FlowProvider>
            </ThemeProvider>
          </FlowMetaProvider>
        </I18nProvider>
      </ReactThunderIDContext.Provider>
    </ThunderIDContext.Provider>
  );
};

export default ThunderIDClientProvider;
