// Copyright 2025-2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  ThunderIDRuntimeError,
  ThunderIDAPIError,
  ConsentConstants,
  EmbeddedFlowComponent,
  EmbeddedFlowType,
  EmbeddedSignInFlowResponse,
  EmbeddedSignInFlowRequest,
  EmbeddedSignInFlowStatus,
  EmbeddedSignInFlowType,
  FieldError,
  FlowMetadataResponse,
  FlowMetaType,
  Preferences,
  logger,
  compileConsentDecisions,
  getFlowMeta,
  isFlowExpiredError,
  replaceLocation,
  resolveResourceEndpoint,
} from '@thunderid/browser';
import {FC, ReactElement, useCallback, useState, useEffect, useMemo, useRef, ReactNode} from 'react';
// eslint-disable-next-line import/no-named-as-default
import BaseSignIn, {BaseSignInProps} from './BaseSignIn';
import useThunderID from '../../../contexts/ThunderID/useThunderID';
import type {FlowExpiryStep} from '../../../hooks/auth/useFlowExpiry';
import useFlowExpiryHandling from '../../../hooks/auth/useFlowExpiryHandling';
import type {FlowExpiryRedirect} from '../../../hooks/auth/useFlowExpiryRedirect';
import {useOAuthCallback} from '../../../hooks/auth/useOAuthCallback';
import useTranslation from '../../../hooks/useTranslation';
import {
  extractErrorMessage,
  FlowErrorBuilder,
  normalizeFlowResponse,
  resolveFlowError,
} from '../../../utils/flowTransformer';
import isConsentApprovalBlocked from '../../../utils/isConsentApprovalBlocked';
import {getCheckedProviderErrorKey, initiateOAuthRedirect, OAUTH_CALLBACK_ERROR} from '../../../utils/oauth';
import {handlePasskeyAuthentication, handlePasskeyRegistration, passkeyFailureInputs} from '../../../utils/passkey';
import removeUrlParams from '../../../utils/removeUrlParams';

/**
 * Render props function parameters
 */
export interface SignInRenderProps {
  /**
   * Additional data from the flow response containing contextual information
   * like consent prompt details and session timeouts.
   */
  additionalData?: Record<string, any>;

  /**
   * Current flow components
   */
  components: EmbeddedFlowComponent[];

  /**
   * Current error if any
   */
  error: Error | null;

  /**
   * Server-side field-level validation errors from the most recent flow response,
   * collapsed to one message per field (first error wins). Empty when no validation
   * failures are active. Render-prop consumers should display these alongside their
   * own client-side validation errors.
   */
  fieldErrors: Record<string, string>;

  /**
   * Function to manually initialize the flow
   */
  initialize: () => Promise<void>;

  /**
   * Whether the flow has been initialized
   */
  isInitialized: boolean;

  /**
   * Loading state indicator
   */
  isLoading: boolean;

  /**
   * The countdown that sends the user back to the application once the flow expires. Set only with
   * `afterFlowExpiredUrl` and while the flow is expired.
   */
  flowExpiryRedirect: FlowExpiryRedirect | null;

  /**
   * Whether the flow execution has expired: its time ran out, or the server refused it as expired.
   * The flow cannot continue: it is started again, or with `afterFlowExpiredUrl` the user is sent back to the
   * application.
   */
  isFlowExpired: boolean;

  /**
   * Whether the flow was started again because the previous one expired, until the user submits a step.
   * Lets the UI tell the user why the form reset.
   */
  isFlowRestarted: boolean;

  /**
   * Flag indicating whether the flow step timeout has expired.
   * Consuming components can use this to disable submit buttons.
   */
  isTimeoutDisabled?: boolean;

  /**
   * Flow metadata returned by the platform (v2 only). `null` while loading or unavailable.
   */
  meta: FlowMetadataResponse | null;

  /**
   * Function to submit authentication data (primary)
   */
  onSubmit: (payload: EmbeddedSignInFlowRequest) => Promise<void>;
}

/**
 * Props for the SignIn component.
 * Matches the interface from the main SignIn component for consistency.
 */
export interface SignInProps {
  /**
   * Where to send the user back to, e.g. the application's URL. With it, an expired flow counts down and redirects
   * there, and a page with no flow to continue, such as a bookmarked URL, goes there straight away. Without it, the
   * flow is started again in place when the application is known. Otherwise the URL comes from the page's `ref`
   * parameter, else the server's default return URL. Set it when the sign-in runs on a page of its own, such as a
   * login portal, rather than inside the application.
   */
  afterFlowExpiredUrl?: string;

  /**
   * Render props function for custom UI
   */
  children?: (props: SignInRenderProps) => ReactNode;

  /**
   * Custom CSS class name for the form container.
   */
  className?: string;

  /**
   * Bounds the sign-in to this organization unit. Sent as `ouId` on the request that starts the
   * `AUTHENTICATION` flow only, never on a continuation.
   */
  organizationUnitId?: string;

  /**
   * Callback function called when authentication fails.
   * @param error - The error that occurred during authentication.
   */
  onError?: (error: Error) => void;

  /**
   * Callback function called when authentication is successful.
   * @param authData - The authentication data returned upon successful completion.
   */
  onSuccess?: (authData: Record<string, any>) => void;

  /**
   * Component-level preferences to override global i18n and theme settings.
   * Preferences are deep-merged with global ones, with component preferences
   * taking precedence. Affects this component and all its descendants.
   */
  preferences?: Preferences;

  /**
   * When a field has been blurred at least once, re-run validation on every subsequent
   * keystroke so a rendered error clears the moment the value becomes valid. Doesn't
   * affect fields that have never been blurred — the user isn't shown errors while
   * initially typing. Default `false` preserves prior behavior.
   */
  revalidateOnChangeAfterBlur?: boolean;

  /**
   * Size variant for the component.
   */
  size?: 'small' | 'medium' | 'large';

  /**
   * Theme variant for the component.
   */
  variant?: BaseSignInProps['variant'];
}

/**
 * State for tracking passkey registration
 */
interface PasskeyState {
  actionId: string | null;
  challenge: string | null;
  creationOptions: string | null;
  error: Error | null;
  executionId: string | null;
  isActive: boolean;
}

/**
 * Sentinel input key carrying the reason a consent prompt was submitted. It is folded into the
 * compiled `consent_decisions` payload and stripped from the inputs, like `__consent_opt__` keys.
 */
const CONSENT_REASON_KEY = '__consent_reason__';

/** Flattens a component tree into a single list, parents before their children. */
const flattenComponents = (comps: EmbeddedFlowComponent[] | undefined): EmbeddedFlowComponent[] =>
  (comps ?? []).flatMap((comp: EmbeddedFlowComponent) => [comp, ...flattenComponents(comp.components)]);

/**
 * Finds the action to submit an expired consent prompt with. A non-primary submit action is
 * preferred so the payload reads as a denial, falling back to any submit action because the server
 * needs an action to route the prompt node. Returns undefined when the view has neither.
 */
const findConsentSubmitActionId = (comps: EmbeddedFlowComponent[] | undefined): string | undefined => {
  const submitActions: EmbeddedFlowComponent[] = flattenComponents(comps).filter(
    (comp: EmbeddedFlowComponent) => comp.id && comp.eventType?.toUpperCase() === 'SUBMIT',
  );
  const denyAction: EmbeddedFlowComponent | undefined = submitActions.find(
    (comp: EmbeddedFlowComponent) => comp.variant?.toLowerCase() !== 'primary',
  );

  return (denyAction ?? submitActions[0])?.id;
};

/**
 * A component-driven SignIn component that provides authentication flow with pre-built styling.
 * This component handles the flow API calls for authentication and delegates UI logic to BaseSignIn.
 * It automatically transforms simple input-based responses into component-driven UI format.
 *
 * @example
 * // Default UI
 * ```tsx
 * import { SignIn } from '@thunderid/react/component-driven';
 *
 * const App = () => {
 *   return (
 *     <SignIn
 *       onSuccess={(authData) => {
 *         console.log('Authentication successful:', authData);
 *       }}
 *       onError={(error) => {
 *         console.error('Authentication failed:', error);
 *       }}
 *       size="medium"
 *       variant="outlined"
 *     />
 *   );
 * };
 * ```
 *
 * @example
 * // Custom UI with render props
 * ```tsx
 * import { SignIn } from '@thunderid/react/component-driven';
 *
 * const App = () => {
 *   return (
 *     <SignIn
 *       onSuccess={(authData) => console.log('Success:', authData)}
 *       onError={(error) => console.error('Error:', error)}
 *     >
 *       {({signIn, isLoading, components, error, isInitialized}) => (
 *         <div className="custom-signin">
 *           <h1>Custom Sign In</h1>
 *           {!isInitialized ? (
 *             <p>Initializing...</p>
 *           ) : error ? (
 *             <div className="error">{error.message}</div>
 *           ) : (
 *             <form onSubmit={(e) => {
 *               e.preventDefault();
 *               signIn({inputs: {username: 'user', password: 'pass'}});
 *             }}>
 *               <button type="submit" disabled={isLoading}>
 *                 {isLoading ? 'Signing in...' : 'Sign In'}
 *               </button>
 *             </form>
 *           )}
 *         </div>
 *       )}
 *     </SignIn>
 *   );
 * };
 * ```
 */
const SignIn: FC<SignInProps> = ({
  className,
  preferences,
  size = 'medium',
  onSuccess,
  onError,
  variant,
  children,
  revalidateOnChangeAfterBlur,
  organizationUnitId,
  afterFlowExpiredUrl = undefined,
}: SignInProps): ReactElement => {
  const {
    applicationId,
    afterSignInUrl,
    baseUrl,
    endpoints,
    signIn,
    isInitialized,
    isLoading,
    meta,
    getStorageManager,
    scopes,
    vendor,
  } = useThunderID();
  const {t} = useTranslation(preferences?.i18n);

  // State management for the flow
  const [components, setComponents] = useState<EmbeddedFlowComponent[]>([]);
  const [additionalData, setAdditionalData] = useState<Record<string, any>>({});
  // Server-side validation errors from the most recent flow response. Updated on every
  // submission; cleared when the next submission begins so stale errors don't linger.
  const [serverFieldErrors, setServerFieldErrors] = useState<FieldError[] | null>(null);
  const [currentExecutionId, setCurrentExecutionId] = useState<string | null>(null);
  const challengeTokenRef: any = useRef<string | null>(null);
  const [isStorageReady, setIsStorageReady] = useState(false);
  const [isFlowInitialized, setIsFlowInitialized] = useState(false);
  // Raw banner error source, resolved on render so the message follows a language change.
  const [flowErrorSource, setFlowErrorSource] = useState<unknown>(null);
  const flowError: Error | null = useMemo(
    () => (flowErrorSource === null ? null : resolveFlowError(flowErrorSource, t)),
    [flowErrorSource, t],
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTimeoutDisabled, setIsTimeoutDisabled] = useState<boolean>(false);
  const [flowExpiryStep, setFlowExpiryStep] = useState<FlowExpiryStep | null>(null);
  // The application the flow was started for. Kept since the URL that carried it is cleaned up, and an
  // expired flow is started again for it.
  const [startedApplicationId, setStartedApplicationId] = useState<string | null>(null);
  // A flow an authorize request started cannot be started again here: the server refuses to start a sign-in
  // directly for such an application, so the user has to go back to it.
  const [isStartedByAuthorizeRequest, setIsStartedByAuthorizeRequest] = useState<boolean>(false);
  // The `ref` the page URL carried when it loaded. It names the application to go back to.
  const [initialRef] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : new URL(window.location.href).searchParams.get('ref'),
  );
  // Why the page has no flow to continue, with no application to start one: nothing to resume, as a bookmarked URL
  // opened in a new tab, or an execution left in this tab that the server no longer accepts.
  const [noFlowReason, setNoFlowReason] = useState<'missing' | 'stale' | null>(null);
  const canRestart: boolean = Boolean(applicationId || startedApplicationId) && !isStartedByAuthorizeRequest;
  const fetchFlowMeta: (query: {id?: string; type?: FlowMetaType}) => Promise<FlowMetadataResponse> = useCallback(
    (query: {id?: string; type?: FlowMetaType}): Promise<FlowMetadataResponse> =>
      getFlowMeta({baseUrl, url: resolveResourceEndpoint('flowMeta', {endpoints}), ...query}),
    [baseUrl, endpoints],
  );
  const {
    clearFlowRestarted,
    expireFlow,
    flowExpiryRedirect,
    isFlowExpired,
    isFlowRestarted,
    restartFlow,
    restartsInPlace,
    returnTarget,
  } = useFlowExpiryHandling({
    afterFlowExpiredUrl,
    canRestart,
    returnUrlLookup: {enabled: isInitialized, fetchMeta: fetchFlowMeta, meta, ref: initialRef},
    // Deferred, since the restart is defined further down.
    restart: (): void => {
      void startFlowAgain();
    },
    step: flowExpiryStep,
  });
  const [passkeyState, setPasskeyState] = useState<PasskeyState>({
    actionId: null,
    challenge: null,
    creationOptions: null,
    error: null,
    executionId: null,
    isActive: false,
  });
  const initializationAttemptedRef: any = useRef(false);
  // The identity provider's error from a callback this tab started, held until it can be submitted to the flow.
  const pendingProviderErrorRef = useRef<EmbeddedSignInFlowRequest | null>(null);
  const oauthCodeProcessedRef: any = useRef(false);
  const passkeyProcessedRef: any = useRef(false);
  // Deadline this component has already auto-submitted for, so a re-run of the timeout effect
  // cannot submit the same expired step twice.
  const timeoutSubmittedForRef = useRef<number | null>(null);
  // The timeout effect is keyed on the deadline alone, so a step that arrives carrying the same
  // deadline would otherwise leave the pending timer holding the previous step's context.
  const timeoutContextRef = useRef<{
    components: EmbeddedFlowComponent[];
    hasConsentPrompt: boolean;
    submit: (payload: EmbeddedSignInFlowRequest) => Promise<void>;
  } | null>(null);
  /**
   * Sets executionId between sessionStorage and state.
   * This ensures both are always in sync.
   */
  const setExecutionId = (executionId: string | null): void => {
    setCurrentExecutionId(executionId);
    if (executionId) {
      sessionStorage.setItem(`${vendor}_execution_id`, executionId);
    } else {
      sessionStorage.removeItem(`${vendor}_execution_id`);
    }
  };

  /**
   * Restore any challenge token persisted before an OAuth redirect.
   * Waits for SDK initialization before reading from storage.
   */
  useEffect(() => {
    if (!isInitialized) return;

    (async (): Promise<void> => {
      try {
        const storageManager: any = await getStorageManager();
        const tempData: any = await storageManager?.getTemporaryData();
        if (tempData?.challengeToken) {
          challengeTokenRef.current = tempData.challengeToken as string;
        }
      } finally {
        setIsStorageReady(true);
      }
    })();
  }, [isInitialized]);

  /**
   * Updates challengeTokenRef immediately (stale-closure safe) and persists via
   * the provider's StorageManager so the token survives OAuth redirects.
   */
  const setChallengeToken = async (challengeToken: string | null): Promise<void> => {
    challengeTokenRef.current = challengeToken;
    try {
      const storageManager: any = await getStorageManager();
      if (storageManager) {
        if (challengeToken) {
          await storageManager.setTemporaryDataParameter('challengeToken', challengeToken);
        } else {
          await storageManager.removeTemporaryDataParameter('challengeToken');
        }
      }
    } catch {
      logger.warn('Failed to persist challenge token in storage.');
    }
  };

  /**
   * Clear all flow-related storage and state.
   */
  const clearFlowState = async (): Promise<void> => {
    // Clear the expired flow state to prevent rendering a stale form with a null executionId.
    // Kept before the first await so callers that do not await this function still apply the
    // reset in one batch, ahead of the setError that follows.
    const executionIdToClear: string | null = currentExecutionId ?? sessionStorage.getItem(`${vendor}_execution_id`);
    setExecutionId(null);
    setComponents([]);
    setAdditionalData({});
    setIsFlowInitialized(false);
    await setChallengeToken(null);
    await clearAuthId(executionIdToClear);
    setIsTimeoutDisabled(false);
    // Reset refs to allow new flows to start properly
    oauthCodeProcessedRef.current = false;
  };

  /**
   * Parse URL parameters used in flows.
   */
  const getUrlParams = (): any => {
    const urlParams: any = new URL(window?.location?.href ?? '').searchParams;

    return {
      applicationId: urlParams.get('applicationId'),
      authId: urlParams.get('authId'),
      code: urlParams.get('code'),
      error: urlParams.get('error'),
      errorDescription: urlParams.get('error_description'),
      executionId: urlParams.get('executionId'),
      nonce: urlParams.get('nonce'),
      state: urlParams.get('state'),
    };
  };

  /**
   * Persist the authId from the URL against its execution so it survives URL cleanup.
   * ThunderIDReactClient.signIn() reads it back with storageManager.getFlowAuthId(executionId),
   * so another tab's sign-in cannot replace it.
   */
  const handleAuthId = async (authId: string | null, executionId: string | null | undefined): Promise<void> => {
    if (authId && executionId) {
      try {
        const storageManager: any = await getStorageManager();
        await storageManager?.setFlowAuthId?.(executionId, authId);
      } catch {
        logger.warn('Failed to store authId in session state storage.');
      }
    }
  };

  /**
   * Remove the authId stored for an execution, leaving other tabs' entries in place.
   */
  const clearAuthId = async (executionId: string | null | undefined): Promise<void> => {
    if (!executionId) {
      return;
    }
    try {
      const storageManager: any = await getStorageManager();
      await storageManager?.removeFlowAuthId?.(executionId);
    } catch {
      logger.warn('Failed to clear authId from session state storage.');
    }
  };

  /**
   * Clean up OAuth-related URL parameters from the browser URL.
   */
  const cleanupOAuthUrlParams = (includeNonce = false): void => {
    if (!window?.location?.href) return;
    const url: any = new URL(window.location.href);
    url.searchParams.delete('error');
    url.searchParams.delete('error_description');
    url.searchParams.delete('code');
    url.searchParams.delete('state');
    if (includeNonce) {
      url.searchParams.delete('nonce');
    }
    window?.history?.replaceState({}, '', url.toString());
  };

  /**
   * Clean up flow-related URL parameters (executionId, authId) from the browser URL.
   * Used after executionId is set in state to prevent using invalidated executionId from URL.
   */
  const cleanupFlowUrlParams = (): void => {
    removeUrlParams('executionId', 'authId', 'applicationId');
  };

  /**
   * Set error state and call onError callback.
   * Ensures isFlowInitialized is true so errors can be displayed in the UI.
   */
  const setError = (source: unknown): void => {
    // Updater form, so React stores a FlowErrorBuilder instead of calling it.
    setFlowErrorSource(() => source);
    setIsFlowInitialized(true);
    onError?.(resolveFlowError(source, t));
  };

  const sessionExpiredError: FlowErrorBuilder = (translate) =>
    new ThunderIDRuntimeError(
      translate('errors.signin.session.expired') ||
        'Your session has expired. Please return to the application and sign in again.',
      'SIGN_IN_ERROR',
      'react',
    );

  const invalidCallbackError: FlowErrorBuilder = (translate) =>
    new ThunderIDRuntimeError(
      translate('errors.signin.callback.invalid') || 'This sign-in link is no longer valid. Please start again.',
      'SIGN_IN_ERROR',
      'react',
    );

  const federatedFailureError: FlowErrorBuilder = (translate) =>
    new ThunderIDRuntimeError(
      translate('errors.signin.federated.failure') ||
        'Sign-in with the identity provider did not complete. Please try again.',
      'SIGN_IN_ERROR',
      'react',
    );

  /**
   * Marks the flow as expired. Unless the flow is started again in place, the error follows from the expiry,
   * set by the effect below; once already expired, it is set again here since a new submission clears it.
   */
  const handleFlowExpired = (): void => {
    if (isFlowExpired && !restartsInPlace) {
      setError(sessionExpiredError);
    } else {
      expireFlow();
    }
  };

  // A flow that starts again in place needs no error: the user only sees the notice on the new flow.
  useEffect(() => {
    if (isFlowExpired && !restartsInPlace) {
      setError(sessionExpiredError);
    }
  }, [isFlowExpired, restartsInPlace]);

  // A page with no flow, such as a bookmarked or shared URL, goes back straight away once the return URL is known.
  // Nothing expired from the user's side, so there is no expired notice or countdown. With nowhere to go, a left
  // over execution reads as an expired session, and a page that never had one reports why it can't sign in.
  useEffect(() => {
    if (!noFlowReason) {
      return;
    }
    const returnUrl: string | undefined = afterFlowExpiredUrl ?? returnTarget?.url;
    if (returnUrl) {
      replaceLocation(returnUrl);
    } else if (returnTarget && noFlowReason === 'stale') {
      handleFlowExpired();
    } else if (returnTarget) {
      setError(invalidCallbackError(t));
    }
  }, [noFlowReason, afterFlowExpiredUrl, returnTarget]);

  /**
   * Handle an OAuth error from URL parameters that has no flow to end.
   * Clears flow state, creates error, and cleans up URL.
   */
  const handleOAuthError = (error: string): void => {
    clearFlowState();
    setError(error === OAUTH_CALLBACK_ERROR ? invalidCallbackError : federatedFailureError);
    cleanupOAuthUrlParams(true);
  };

  /**
   * Handle REDIRECTION response by storing flow state and redirecting to OAuth provider.
   */
  const handleRedirection = async (response: EmbeddedSignInFlowResponse): Promise<boolean> => {
    if (response.type === EmbeddedSignInFlowType.Redirection) {
      const redirectURL: any = (response.data as any)?.redirectURL || (response as any)?.redirectURL;

      if (redirectURL && window?.location) {
        if (response.executionId) {
          setExecutionId(response.executionId);
        }
        await setChallengeToken(response.challengeToken ?? null);

        const urlParams: any = getUrlParams();
        await handleAuthId(urlParams.authId, response.executionId);

        initiateOAuthRedirect(redirectURL, vendor);
        return true;
      }
    }
    return false;
  };

  /**
   * Handle ERROR and COMPLETE responses. Returns true if fully handled.
   * ERROR + executionId: recoverable — session preserved for retry.
   * ERROR + no executionId: terminal — clear state and surface the error.
   */
  const handleTerminalResponse = async (response: EmbeddedSignInFlowResponse): Promise<boolean> => {
    if (response.flowStatus === EmbeddedSignInFlowStatus.Error) {
      // Propagate OAuth error to the client
      if (response.redirectUrl && window?.location) {
        setIsSubmitting(false);
        await clearFlowState();
        cleanupOAuthUrlParams(true);
        onError?.(new Error(extractErrorMessage(response, t)));
        window.location.href = response.redirectUrl;

        return true;
      }

      if (response.executionId) {
        // Recoverable: session still alive. Show inline error without firing onError.
        setExecutionId(response.executionId);
        await setChallengeToken(response.challengeToken ?? null);
        setIsFlowInitialized(true);
        setFlowErrorSource(response);
        return true;
      }
      // Terminal: backend invalidated the session — clear all state.
      await clearFlowState();
      setError(response);
      cleanupFlowUrlParams();
      return true;
    }

    if (response.flowStatus === EmbeddedSignInFlowStatus.Complete) {
      // Get redirectUrl from response (from /oauth2/auth/callback) or fall back to afterSignInUrl
      const redirectUrl: any = (response as any)?.redirectUrl || (response as any)?.redirect_uri;
      const finalRedirectUrl: any = redirectUrl || afterSignInUrl;

      // Clear submitting state before redirect
      setIsSubmitting(false);

      // Clear all OAuth-related storage on successful completion
      const completedExecutionId: string | null =
        response.executionId || currentExecutionId || sessionStorage.getItem(`${vendor}_execution_id`);
      setExecutionId(null);
      await setChallengeToken(null);
      setIsFlowInitialized(false);
      sessionStorage.removeItem(`${vendor}_execution_id`);
      await clearAuthId(completedExecutionId);

      // Clean up OAuth URL params before redirect
      cleanupOAuthUrlParams(true);

      if (onSuccess) {
        onSuccess({
          redirectUrl: finalRedirectUrl,
          ...(response.data || {}),
        });
      }

      if (finalRedirectUrl && window?.location) {
        window.location.href = finalRedirectUrl;
      }

      return true;
    }

    return false;
  };

  /**
   * Initialize the authentication flow.
   * Priority: executionId > applicationId (from context) > applicationId (from URL)
   */
  const initializeFlow = async (): Promise<void> => {
    const urlParams: any = getUrlParams();

    // Reset OAuth code processed ref when starting a new flow
    oauthCodeProcessedRef.current = false;
    // Clear stale serverFieldErrors so the new flow doesn't inherit them via render-prop.
    setServerFieldErrors(null);

    await handleAuthId(urlParams.authId, urlParams.executionId);

    const effectiveApplicationId: any = applicationId || urlParams.applicationId || startedApplicationId;
    if (effectiveApplicationId) {
      setStartedApplicationId(effectiveApplicationId);
    }
    if (urlParams.authId) {
      setIsStartedByAuthorizeRequest(true);
    }

    // On a page refresh the executionId is no longer in the URL (it is scrubbed by
    // cleanupFlowUrlParams after the first load). Fall back to the executionId persisted in
    // sessionStorage so the in-progress flow can be resumed instead of starting a new flow.
    // This is required for authorization_code apps where direct new-flow initiation is blocked
    // server-side and the flow must be initiated through the OAuth /authorize endpoint.
    const storedExecutionId: any = !urlParams.executionId ? sessionStorage.getItem(`${vendor}_execution_id`) : null;
    const resumeExecutionId: any = urlParams.executionId || storedExecutionId;

    // Nothing to resume and nothing to start: the effect below sends the user back, or reports the error.
    if (!resumeExecutionId && !effectiveApplicationId) {
      setNoFlowReason('missing');

      return;
    }

    try {
      setFlowErrorSource(null);

      let response: EmbeddedSignInFlowResponse;

      if (resumeExecutionId) {
        try {
          response = (await signIn({
            executionId: resumeExecutionId,
            ...(challengeTokenRef.current ? {challengeToken: challengeTokenRef.current} : {}),
          })) as EmbeddedSignInFlowResponse;
        } catch (resumeError) {
          // Only treat a stale/expired session (HTTP 400 from the server, meaning the stored
          // executionId is no longer valid) as a recoverable condition. Transient failures
          // such as 5xx server errors or network errors are rethrown so they surface correctly.
          const isStaleSession: boolean =
            storedExecutionId &&
            resumeExecutionId === storedExecutionId &&
            resumeError instanceof ThunderIDAPIError &&
            resumeError.statusCode === 400;

          // An execution left in this tab that the server no longer accepts is not this page's flow. With no
          // application to start one, the page has no flow, as a bookmarked URL opened in a new tab does.
          if (isStaleSession && !effectiveApplicationId) {
            setExecutionId(null);
            await clearAuthId(resumeExecutionId);
            setNoFlowReason('stale');
            return;
          }
          // An execution the server refused as expired takes the same path as any other expiry.
          if (isFlowExpiredError(resumeError)) {
            throw resumeError;
          }

          if (isStaleSession) {
            setExecutionId(null);
            await clearAuthId(resumeExecutionId);
            response = (await signIn({
              applicationId: effectiveApplicationId,
              flowType: EmbeddedFlowType.Authentication,
              ...(scopes && {scopes}),
              ...(organizationUnitId && {ouId: organizationUnitId}),
            })) as EmbeddedSignInFlowResponse;
          } else {
            throw resumeError;
          }
        }
      } else {
        response = (await signIn({
          applicationId: effectiveApplicationId,
          flowType: EmbeddedFlowType.Authentication,
          ...(scopes && {scopes}),
          ...(organizationUnitId && {ouId: organizationUnitId}),
        })) as EmbeddedSignInFlowResponse;
      }

      if (await handleRedirection(response)) {
        return;
      }

      // Handle a flow that completes (or errors) on the very first step — e.g. a reused SSO
      // session lets the backend return COMPLETE immediately with no UI components. Without
      // this the UI would fall through with no components and spin forever.
      if (await handleTerminalResponse(response)) {
        // Only reset the init gate for unrecoverable Error responses so the user can retry;
        // Complete-without-redirect would otherwise kick off a fresh flow unintentionally.
        if (response.flowStatus === EmbeddedSignInFlowStatus.Error && !response.executionId) {
          initializationAttemptedRef.current = false;
        }
        return;
      }

      const {
        executionId: normalizedExecutionId,
        components: normalizedComponents,
        additionalData: normalizedAdditionalData,
      } = normalizeFlowResponse(
        response,
        t,
        {
          resolveTranslations: false,
        },
        meta,
      );

      await setChallengeToken(response.challengeToken ?? null);

      if (normalizedExecutionId && normalizedComponents) {
        setExecutionId(normalizedExecutionId);
        setComponents(normalizedComponents);
        setAdditionalData(normalizedAdditionalData ?? {});
        setFlowExpiryStep({expiresIn: response.expiresIn});
        setIsFlowInitialized(true);
        setIsTimeoutDisabled(false);
        // The URL's authId belongs to this execution even when the URL had no executionId.
        await handleAuthId(urlParams.authId, normalizedExecutionId);
        // Clean up executionId from URL after setting it in state
        cleanupFlowUrlParams();
      }
    } catch (error) {
      const err: any = error;
      await clearFlowState();

      if (isFlowExpiredError(error)) {
        handleFlowExpired();
        return;
      }

      setError(err);
      initializationAttemptedRef.current = false;
    }
  };

  /**
   * Initialize the flow and handle cleanup of stale flow state.
   */
  useEffect(() => {
    const urlParams: any = getUrlParams();

    // Check for OAuth error in URL
    if (urlParams.error) {
      // A provider error the callback checked for this tab's flow is submitted to it, so the flow ends the sign-in and
      // tells the application.
      const storedExecutionId: string | null = sessionStorage.getItem(`${vendor}_execution_id`);
      const checkedProviderError: string | null = sessionStorage.getItem(getCheckedProviderErrorKey(vendor));
      sessionStorage.removeItem(getCheckedProviderErrorKey(vendor));
      if (storedExecutionId && checkedProviderError === urlParams.error && urlParams.error !== OAUTH_CALLBACK_ERROR) {
        oauthCodeProcessedRef.current = true;
        pendingProviderErrorRef.current = {
          executionId: storedExecutionId,
          inputs: {
            error: urlParams.error,
            ...(urlParams.errorDescription && {error_description: urlParams.errorDescription}),
          },
        };
        cleanupOAuthUrlParams(true);
        return;
      }
      handleOAuthError(urlParams.error);
      return;
    }

    handleAuthId(urlParams.authId, urlParams.executionId);

    // Skip OAuth code processing - let the dedicated OAuth useEffect handle it
    // No action needed here as the dedicated useEffect will handle it
  }, []);

  useEffect(() => {
    // Only initialize if we're not processing an OAuth callback or submission.
    // Wait for isStorageReady so the challenge token is restored from storage before
    // we attempt to resume a persisted executionId — the server requires it.
    const currentUrlParams: any = getUrlParams();
    if (
      isInitialized &&
      isStorageReady &&
      !isLoading &&
      !isFlowInitialized &&
      !initializationAttemptedRef.current &&
      !currentExecutionId &&
      !currentUrlParams.code &&
      !currentUrlParams.state &&
      !isSubmitting &&
      !oauthCodeProcessedRef.current
    ) {
      initializationAttemptedRef.current = true;
      initializeFlow();
    }
  }, [isInitialized, isStorageReady, isLoading, isFlowInitialized, currentExecutionId]);

  /**
   * Handle form submission from BaseSignIn or render props.
   */
  const handleSubmit = async (payload: EmbeddedSignInFlowRequest): Promise<void> => {
    // Use executionId from payload if available, otherwise fall back to currentExecutionId
    const effectiveExecutionId: any = payload.executionId || currentExecutionId;

    if (!effectiveExecutionId) {
      throw new Error('No active flow ID');
    }

    let processedInputs: Record<string, any> = {...payload.inputs};

    // Read and strip the sentinel up front so it can never reach the wire as an input
    const consentReason: string | undefined = processedInputs[CONSENT_REASON_KEY];
    delete processedInputs[CONSENT_REASON_KEY];

    // Auto-compile consent decisions if we are currently on a consent prompt step
    if (additionalData?.['consentPrompt']) {
      try {
        const consentPromptRawData: any = additionalData['consentPrompt'];
        const purposes: any[] =
          typeof consentPromptRawData === 'string'
            ? JSON.parse(consentPromptRawData)
            : consentPromptRawData.purposes || consentPromptRawData;

        // Find the action component to determine if it was a deny action
        let isDeny = false;
        if (payload.action) {
          // Flatten components to find the action
          const findAction = (comps: any[]): any => {
            if (!comps || comps.length === 0) return null;

            const found: any = comps.find((c: any) => c.id === payload.action);
            if (found) return found;

            return comps.reduce((acc: any, c: any) => {
              if (acc) return acc;
              if (c.components) return findAction(c.components);
              return null;
            }, null);
          };

          const submitAction: any = findAction(components);

          if (submitAction && submitAction.variant?.toLowerCase() !== 'primary') {
            isDeny = true;
          }
        }

        // An expired prompt is never an approval, whichever action carried the submission
        if (consentReason === ConsentConstants.REASON_TIMEOUT) {
          isDeny = true;
        }

        // Approval waits while an approved authorization detail shows a value that cannot be submitted
        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
        if (!isDeny && isConsentApprovalBlocked(purposes, processedInputs)) {
          return;
        }

        // An explicit denial carries a reason too, so the server never has to infer one
        const reason: string | undefined = consentReason ?? (isDeny ? ConsentConstants.REASON_USER_DENIED : undefined);

        processedInputs = compileConsentDecisions(processedInputs, purposes, {
          approved: !isDeny,
          ...(reason ? {reason} : {}),
        });
      } catch (e) {
        // Failed to construct consent_decisions payload automatically
      }
    }

    try {
      setIsSubmitting(true);
      clearFlowRestarted();
      setFlowErrorSource(null);
      // Clear any field errors from the previous response before the new round-trip.
      setServerFieldErrors(null);

      const response: EmbeddedSignInFlowResponse = (await signIn({
        executionId: effectiveExecutionId,
        ...payload,
        inputs: processedInputs,
        ...(challengeTokenRef.current ? {challengeToken: challengeTokenRef.current} : {}),
      })) as EmbeddedSignInFlowResponse;

      if (await handleRedirection(response)) {
        return;
      }
      if (
        response.data?.additionalData?.['passkeyChallenge'] ||
        response.data?.additionalData?.['passkeyCreationOptions']
      ) {
        const {passkeyChallenge, passkeyCreationOptions}: any = response.data.additionalData;
        const effectiveExecutionIdForPasskey: any = response.executionId || effectiveExecutionId;

        // Reset passkey processed ref to allow processing
        passkeyProcessedRef.current = false;

        await setChallengeToken(response.challengeToken ?? null);

        // Set passkey state to trigger the passkey
        setPasskeyState({
          actionId: 'submit',
          challenge: passkeyChallenge,
          creationOptions: passkeyCreationOptions,
          error: null,
          executionId: effectiveExecutionIdForPasskey,
          isActive: true,
        });
        setIsSubmitting(false);

        return;
      }

      // Handle terminal flow statuses before normalization.
      if (await handleTerminalResponse(response)) {
        return;
      }

      const {
        executionId: normalizedExecutionId,
        components: normalizedComponents,
        additionalData: normalizedAdditionalData,
      } = normalizeFlowResponse(
        response,
        t,
        {
          resolveTranslations: false,
        },
        meta,
      );

      // Always update challenge token on any INCOMPLETE response — token rotates every step.
      await setChallengeToken(response.challengeToken ?? null);

      // Update executionId if response contains a new one
      if (normalizedExecutionId && normalizedComponents) {
        setExecutionId(normalizedExecutionId);
        setComponents(normalizedComponents);
        setAdditionalData(normalizedAdditionalData ?? {});
        setFlowExpiryStep({expiresIn: response.expiresIn});
        setIsTimeoutDisabled(false);
        // Ensure flow is marked as initialized when we have components
        setIsFlowInitialized(true);
        // Clean up executionId from URL after setting it in state
        cleanupFlowUrlParams();

        // Surface server-side validation failures so BaseSignIn can inject them into
        // the form-level fieldErrors state used by the render-prop / default UI.
        const responseFieldErrors: FieldError[] | undefined = (response.data as any)?.fieldErrors;
        if (responseFieldErrors && responseFieldErrors.length > 0) {
          setServerFieldErrors(responseFieldErrors);
        }

        // Display error from INCOMPLETE response
        if ((response as any)?.error) {
          setFlowErrorSource(response);
        }
      }
    } catch (error) {
      const err: any = error;
      await clearFlowState();

      if (isFlowExpiredError(error)) {
        handleFlowExpired();
        return;
      }

      setError(err);
      return;
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submits a held provider error once the challenge token is restored, which the flow requires.
  useEffect(() => {
    const pending: EmbeddedSignInFlowRequest | null = pendingProviderErrorRef.current;
    if (!pending || !isInitialized || !isStorageReady || isLoading) {
      return;
    }
    pendingProviderErrorRef.current = null;
    setExecutionId(pending.executionId ?? null);
    void handleSubmit(pending);
  }, [isInitialized, isStorageReady, isLoading]);

  /**
   * Handle step timeout if configured in additionalData.
   *
   * An expired consent prompt is auto-submitted as a denial carrying the timeout reason, because its
   * actions no longer lead anywhere and the user would otherwise be stranded on the prompt. The
   * server discards those decisions and records nothing. Every other kind of step surfaces the
   * expiry error instead.
   */
  timeoutContextRef.current = {
    components,
    hasConsentPrompt: Boolean(additionalData?.['consentPrompt']),
    submit: handleSubmit,
  };

  useEffect(() => {
    const timeoutMs: number = Number(additionalData?.['stepTimeout']) || 0;
    if (timeoutMs <= 0 || !isFlowInitialized) {
      setIsTimeoutDisabled(false);
      return undefined;
    }

    const handleTimeout = (): void => {
      setIsTimeoutDisabled(true);

      const expiredError: FlowErrorBuilder = (translate) =>
        new Error(translate('errors.signin.timeout') || 'Time allowed to complete the step has expired.');

      // Read through the ref so the timer always sees the step that is on screen when it fires
      const context = timeoutContextRef.current;
      const actionId: string | undefined = context?.hasConsentPrompt
        ? findConsentSubmitActionId(context.components)
        : undefined;

      // Without an action the prompt node cannot be routed, so there is nothing to submit
      if (actionId && context && timeoutSubmittedForRef.current !== timeoutMs) {
        timeoutSubmittedForRef.current = timeoutMs;
        context
          .submit({action: actionId, inputs: {[CONSENT_REASON_KEY]: ConsentConstants.REASON_TIMEOUT}})
          .catch(() => setError(expiredError));
        return;
      }

      setError(expiredError);
    };

    const timerId: ReturnType<typeof setTimeout> = setTimeout(handleTimeout, Math.max(0, timeoutMs - Date.now()));

    return () => clearTimeout(timerId);
  }, [additionalData?.['stepTimeout'], isFlowInitialized, t]);

  /**
   * Starts an expired flow again for the application it was started for. The expired execution is dropped
   * from the URL and storage first, so the new flow does not resume it.
   */
  const startFlowAgain = async (): Promise<void> => {
    await clearFlowState();
    cleanupFlowUrlParams();
    setFlowExpiryStep(null);
    await initializeFlow();
  };

  /**
   * Handle authentication errors.
   */
  const handleError = (error: Error): void => {
    setError(error);
  };

  useOAuthCallback({
    currentExecutionId,
    executionIdStorageKey: `${vendor}_execution_id`,
    isInitialized: isInitialized && !isLoading && isStorageReady,
    isSubmitting,
    onError: (err: any) => {
      clearFlowState();
      setError(err instanceof Error ? err : new Error(String(err)));
    },
    onSubmit: async (payload: any) => handleSubmit({executionId: payload.executionId, inputs: payload.inputs}),
    processedRef: oauthCodeProcessedRef,
    setExecutionId,
  });

  /**
   * Handle passkey authentication/registration when passkey state becomes active.
   * This effect auto-triggers the browser passkey popup and submits the result.
   */
  useEffect(() => {
    if (
      !passkeyState.isActive ||
      (!passkeyState.challenge && !passkeyState.creationOptions) ||
      !passkeyState.executionId
    ) {
      return;
    }

    // Prevent re-processing
    if (passkeyProcessedRef.current) {
      return;
    }
    passkeyProcessedRef.current = true;

    const performPasskeyProcess = async (): Promise<void> => {
      let inputs: Record<string, string>;

      try {
        if (passkeyState.challenge) {
          const passkeyResponse: any = await handlePasskeyAuthentication(passkeyState.challenge);
          const passkeyResponseObj: any = JSON.parse(passkeyResponse);

          inputs = {
            authenticatorData: passkeyResponseObj.response.authenticatorData,
            clientDataJSON: passkeyResponseObj.response.clientDataJSON,
            credentialId: passkeyResponseObj.id,
            signature: passkeyResponseObj.response.signature,
            userHandle: passkeyResponseObj.response.userHandle,
          };
        } else {
          const passkeyResponse: any = await handlePasskeyRegistration(passkeyState.creationOptions!);
          const passkeyResponseObj: any = JSON.parse(passkeyResponse);

          inputs = {
            attestationObject: passkeyResponseObj.response.attestationObject,
            clientDataJSON: passkeyResponseObj.response.clientDataJSON,
            credentialId: passkeyResponseObj.id,
          };
        }
      } catch (error) {
        // The flow is waiting for the passkey, so tell it the prompt failed and show the step it returns.
        inputs = passkeyFailureInputs(error);
      }

      await handleSubmit({
        executionId: passkeyState.executionId ?? undefined,
        inputs,
      });
    };

    performPasskeyProcess()
      .then(() => {
        setPasskeyState({
          actionId: null,
          challenge: null,
          creationOptions: null,
          error: null,
          executionId: null,
          isActive: false,
        });
      })
      .catch((error: any) => {
        setPasskeyState((prev: any) => ({...prev, error: error as Error, isActive: false}));
        setError(error);
      });
  }, [passkeyState.isActive, passkeyState.challenge, passkeyState.creationOptions, passkeyState.executionId]);

  if (children) {
    // Collapse the server FieldError[] array to a single message per field map for
    // render-prop consumers. First error per field wins. Multi-error cases per
    // field are rare in practice (server typically returns one rule failure per
    // field in current flows) and consumers needing the full array can still read
    // it from the raw flow response.
    const renderPropFieldErrors: Record<string, string> = {};
    if (serverFieldErrors) {
      for (const fe of serverFieldErrors) {
        if (!(fe.identifier in renderPropFieldErrors)) {
          renderPropFieldErrors[fe.identifier] = fe.message;
        }
      }
    }

    const renderProps: SignInRenderProps = {
      additionalData,
      components,
      error: flowError,
      fieldErrors: renderPropFieldErrors,
      initialize: initializeFlow,
      isInitialized: isFlowInitialized,
      flowExpiryRedirect,
      isFlowExpired,
      isFlowRestarted,
      isLoading: isLoading || isSubmitting || !isInitialized,
      isTimeoutDisabled,
      meta,
      onSubmit: handleSubmit,
    };

    return <>{children(renderProps)}</>;
  }
  // Otherwise, render the default BaseSignIn component
  return (
    <BaseSignIn
      additionalData={additionalData}
      components={components}
      isLoading={isLoading || !isInitialized || !isFlowInitialized}
      flowExpiryRedirect={flowExpiryRedirect}
      isFlowExpired={isFlowExpired}
      isFlowRestarted={isFlowRestarted}
      isTimeoutDisabled={isTimeoutDisabled}
      onRestart={restartsInPlace ? restartFlow : undefined}
      onSubmit={handleSubmit}
      onError={handleError}
      error={flowError}
      className={className}
      size={size}
      variant={variant}
      preferences={preferences}
      revalidateOnChangeAfterBlur={revalidateOnChangeAfterBlur}
      serverFieldErrors={serverFieldErrors}
    />
  );
};

export default SignIn;
