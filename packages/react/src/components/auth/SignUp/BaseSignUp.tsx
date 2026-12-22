// Copyright 2025-2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  EmbeddedSignUpFlowRequest,
  EmbeddedSignUpFlowResponse,
  EmbeddedSignUpFlowStatus,
  EmbeddedSignUpFlowType,
  withVendorCSSClassPrefix,
  EmbeddedFlowComponentType,
  FieldError,
  createPackageComponentLogger,
  buildValidatorFromRules,
  isFlowExpiredError,
  Preferences,
} from '@thunderid/browser';
import {FC, ReactElement, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import useStyles from './BaseSignUp.styles';
import ComponentRendererContext, {
  ComponentRendererMap,
} from '../../../contexts/ComponentRenderer/ComponentRendererContext';
import FlowProvider from '../../../contexts/Flow/FlowProvider';
import useFlow from '../../../contexts/Flow/useFlow';
import ComponentPreferencesContext from '../../../contexts/I18n/ComponentPreferencesContext';
import useTheme from '../../../contexts/Theme/useTheme';
import useThunderID from '../../../contexts/ThunderID/useThunderID';
import useFlowExpiryHandling from '../../../hooks/auth/useFlowExpiryHandling';
import type {FlowExpiryRedirect} from '../../../hooks/auth/useFlowExpiryRedirect';
import useStepExpiry from '../../../hooks/auth/useStepExpiry';
import {useForm, FormField} from '../../../hooks/useForm';
import useTranslation from '../../../hooks/useTranslation';
import {cx} from '../../../styles/emotion';
import composeAffixedInputs from '../../../utils/composeAffixedInputs';
import {normalizeFlowResponse, extractErrorMessage, resolveFlowError} from '../../../utils/flowTransformer';
import getAuthComponentHeadings from '../../../utils/getAuthComponentHeadings';
import {handlePasskeyRegistration, passkeyFailureInputs} from '../../../utils/passkey';
import removeUrlParams from '../../../utils/removeUrlParams';
import AlertPrimitive from '../../primitives/Alert/Alert';
// eslint-disable-next-line import/no-named-as-default
import CardPrimitive, {CardProps} from '../../primitives/Card/Card';
import Logo from '../../primitives/Logo/Logo';
import Spinner from '../../primitives/Spinner/Spinner';
import Typography from '../../primitives/Typography/Typography';
import {renderSignUpComponents} from '../flow/AuthOptionFactory';
import FlowExpired from '../flow/FlowExpired';

const logger: ReturnType<typeof createPackageComponentLogger> = createPackageComponentLogger(
  '@thunderid/react',
  'BaseSignUp',
);

/**
 * State for tracking passkey registration
 */
interface PasskeyState {
  actionId: string | null;
  creationOptions: string | null;
  error: Error | null;
  executionId: string | null;
  isActive: boolean;
}

/**
 * Render props for custom UI rendering
 */
export interface BaseSignUpRenderProps {
  /**
   * Additional data from the current flow step (e.g. `source` lookups for `KEY_VALUE_LIST`)
   */
  additionalData: Record<string, unknown>;

  /**
   * The countdown that sends the user back to the application once the flow expires. Set only with
   * `afterFlowExpiredUrl` and while the flow is expired.
   */
  flowExpiryRedirect: FlowExpiryRedirect | null;

  /**
   * Whether the flow was started again because the previous one expired, until the user submits a step.
   */
  isFlowRestarted: boolean;

  /**
   * Flow components
   */
  components: any[];

  /**
   * API error (if any)
   */
  error?: Error | null;

  /**
   * Field validation errors
   */
  fieldErrors: Record<string, string>;

  /**
   * Function to handle input changes
   */
  handleInputChange: (name: string, value: string) => void;

  /**
   * Function to handle form submission
   */
  handleSubmit: (component: any, data?: Record<string, any>) => Promise<void>;

  /**
   * Whether the flow execution has expired: its time ran out, or the server refused it as expired.
   * The flow cannot continue, so the user has to start again from the application.
   */
  isFlowExpired: boolean;

  /**
   * Loading state
   */
  isLoading: boolean;

  /**
   * Whether the form is valid
   */
  isValid: boolean;

  /**
   * Flow messages
   */
  messages: {message: string; type: string}[];

  /**
   * Flow subtitle
   */
  subtitle: string;

  /**
   * Flow title
   */
  title: string;

  /**
   * Touched fields
   */
  touched: Record<string, boolean>;

  /**
   * Function to validate the form
   */
  validateForm: () => {fieldErrors: Record<string, string>; isValid: boolean};

  /**
   * Form values
   */
  values: Record<string, string>;
}

/**
 * Props for the BaseSignUp component.
 */
export interface BaseSignUpProps {
  /**
   * Where to send the user once the flow expires, e.g. the application's URL. With it, an expired flow counts
   * down and redirects there. Without it, the flow is started again in place.
   */
  afterFlowExpiredUrl?: string;

  /**
   * URL to redirect after successful sign-up.
   */
  afterSignUpUrl?: string;

  /**
   * Custom CSS class name for the submit button.
   */
  buttonClassName?: string;

  /**
   * Render props function for custom UI
   */
  children?: (props: BaseSignUpRenderProps) => ReactNode;

  /**
   * Custom CSS class name for the form container.
   */
  className?: string;

  /**
   * Error object to display
   */
  error?: Error | null;

  /**
   * Custom CSS class name for error messages.
   */
  errorClassName?: string;

  /**
   * HTML id attribute for the form container.
   */
  id?: string;

  /**
   * Custom CSS class name for form inputs.
   */
  inputClassName?: string;

  isInitialized?: boolean;

  /**
   * Custom CSS class name for info messages.
   */
  messageClassName?: string;

  /**
   * Callback function called when the sign-up flow completes and requires redirection.
   * This allows platform-specific handling of redirects (e.g., Next.js router.push).
   * @param response - The response from the sign-up flow containing the redirect URL, etc.
   */
  onComplete?: (response: EmbeddedSignUpFlowResponse) => void;

  /**
   * Callback function called when sign-up fails.
   * @param error - The error that occurred during sign-up.
   */
  onError?: (error: Error) => void;

  /**
   * Callback function called when sign-up flow status changes.
   * @param response - The current sign-up response.
   */
  onFlowChange?: (response: EmbeddedSignUpFlowResponse) => void;

  /**
   * Function to initialize sign-up flow.
   * @returns Promise resolving to the initial sign-up response.
   */
  onInitialize?: (payload?: EmbeddedSignUpFlowRequest) => Promise<EmbeddedSignUpFlowResponse>;

  /**
   * Function to handle sign-up steps.
   * @param payload - The sign-up payload.
   * @returns Promise resolving to the sign-up response.
   */
  onSubmit?: (payload: EmbeddedSignUpFlowRequest) => Promise<EmbeddedSignUpFlowResponse>;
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
   *  Whether to redirect after sign-up.
   */
  shouldRedirectAfterSignUp?: boolean;

  /**
   * Whether to show the logo.
   */
  showLogo?: boolean;

  /**
   * Whether to show the subtitle.
   */
  showSubtitle?: boolean;

  /**
   * Whether to show the title.
   */
  showTitle?: boolean;

  /**
   * Size variant for the component.
   */
  size?: 'small' | 'medium' | 'large';

  /**
   * Theme variant for the component.
   */
  variant?: CardProps['variant'];
}

/**
 * Internal component that consumes FlowContext and renders the sign-up UI.
 */
const BaseSignUpContent: FC<BaseSignUpProps> = ({
  afterSignUpUrl,
  afterFlowExpiredUrl = undefined,
  onInitialize,
  onSubmit,
  onError,
  onFlowChange,
  onComplete,
  error: externalError,
  id,
  className = '',
  inputClassName = '',
  buttonClassName = '',
  errorClassName = '',
  messageClassName = '',
  size = 'medium',
  variant = 'outlined',
  isInitialized,
  children,
  showTitle = true,
  showSubtitle = true,
  revalidateOnChangeAfterBlur = false,
}: BaseSignUpProps): ReactElement => {
  const {theme, colorScheme} = useTheme();
  const customRenderers: ComponentRendererMap = useContext(ComponentRendererContext);
  const {t} = useTranslation();
  const {subtitle: flowSubtitle, title: flowTitle, messages: flowMessages, addMessage, clearMessages} = useFlow();
  const {meta, isInitialized: isSdkInitialized, getStorageManager, vendor} = useThunderID();
  const styles: any = useStyles(theme, colorScheme);

  const [isLoading, setIsLoading] = useState(false);
  const [isFlowInitialized, setIsFlowInitialized] = useState(false);
  const [currentFlow, setCurrentFlow] = useState<EmbeddedSignUpFlowResponse | null>(null);
  // Bumped to run the mount-time initialization again for an expired flow.
  const [restartCount, setRestartCount] = useState<number>(0);
  const {
    clearFlowRestarted,
    expireFlow,
    flowExpiryRedirect,
    isFlowExpired,
    isFlowRestarted,
    restartFlow,
    restartsInPlace,
  } = useFlowExpiryHandling({
    afterFlowExpiredUrl,
    canRestart: true,
    // Deferred, since the restart is defined further down.
    restart: (): void => startFlowAgain(),
    step: currentFlow,
  });
  // An expiry the flow restarts from in place is not an error for the application.
  const reportError = (error: unknown): void => {
    if (restartsInPlace && isFlowExpiredError(error)) return;
    onError?.(error as Error);
  };
  // Raw error source, resolved on render so the message follows a language change.
  const [apiErrorSource, setApiErrorSource] = useState<unknown>(null);
  const apiError: Error | null = useMemo(
    () => (apiErrorSource === null ? null : resolveFlowError(apiErrorSource, t)),
    [apiErrorSource, t],
  );
  const [isStorageReady, setIsStorageReady] = useState(false);
  const [passkeyState, setPasskeyState] = useState<PasskeyState>({
    actionId: null,
    creationOptions: null,
    error: null,
    executionId: null,
    isActive: false,
  });
  const challengeTokenRef: any = useRef<string | null>(null);

  const initializationAttemptedRef: any = useRef(false);
  const passkeyProcessedRef: any = useRef(false);
  // A completed flow leaves its last step rendered while the consumer navigates away, and the
  // redirect is not instantaneous. Latch the completion so the still-visible submit actions cannot
  // fire again: the executionId is spent, and re-submitting would start a whole new sign-up flow.
  const isFlowCompletedRef = useRef(false);
  // Tears down the active popup's listener and poll, so neither outlives the component.
  const cleanupActivePopupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanupActivePopupRef.current?.(), []);

  /**
   * Restore the challenge token of the flow this page continues, as after a link in an email.
   */
  useEffect(() => {
    if (!isSdkInitialized) return;

    (async (): Promise<void> => {
      try {
        const storageManager: any = await getStorageManager();
        const executionIdToRestore: string | null = new URL(window.location.href).searchParams.get('executionId');
        const storedToken: string | undefined = executionIdToRestore
          ? await storageManager?.getFlowChallengeToken(executionIdToRestore)
          : undefined;
        if (storedToken) {
          challengeTokenRef.current = storedToken;
        }
      } catch {
        // StorageManager unavailable — continue without persisted token
      } finally {
        setIsStorageReady(true);
      }
    })();
  }, [isSdkInitialized]);

  /**
   * Updates challengeTokenRef immediately (stale-closure safe) and persists the token
   * for its flow via the provider's StorageManager, so it survives OAuth redirects.
   */
  const setChallengeToken = async (
    challengeToken: string | null,
    executionId: string | null | undefined,
  ): Promise<void> => {
    challengeTokenRef.current = challengeToken;
    try {
      const storageManager: any = await getStorageManager();
      if (storageManager && executionId) {
        await storageManager.setFlowChallengeToken(executionId, challengeToken);
      }
    } catch {
      logger.warn('Failed to persist challenge token in storage.');
    }
  };

  /**
   * Handle error responses. The message is resolved from the stored source on render.
   */
  const handleError: any = useCallback(
    (error: unknown) => {
      if (isFlowExpiredError(error)) {
        expireFlow();
      }
      setApiErrorSource(error);
    },
    [expireFlow],
  );

  // Flow messages hold plain strings, so re-add the message on a new error or a changed text.
  // Keyed on the text, not `t`, so an unstable translator cannot re-run this on every render.
  const apiErrorMessage: string | undefined = apiError?.message;
  useEffect(() => {
    if (!apiErrorMessage) return;

    clearMessages();
    addMessage({message: apiErrorMessage, type: 'error'});
  }, [apiErrorSource, apiErrorMessage, addMessage, clearMessages]);

  /**
   * Normalize flow response to ensure component-driven format
   * Uses normalizeFlowResponse for modern API format responses
   */
  const normalizeFlowResponseLocal: any = useCallback(
    (response: EmbeddedSignUpFlowResponse): EmbeddedSignUpFlowResponse => {
      if (response?.data) {
        const {components} = normalizeFlowResponse(
          response,
          t,
          {
            defaultErrorKey: 'components.signUp.errors.generic',
            resolveTranslations: false,
          },
          meta,
        );

        return {
          ...response,
          data: {
            ...(response.data as any),
            components,
          },
        } as EmbeddedSignUpFlowResponse;
      }

      return response;
    },
    [t, meta],
  );

  /**
   * Extract form fields from flow components
   */
  const extractFormFields: any = useCallback(
    (components: any[]): FormField[] => {
      const fields: FormField[] = [];

      const processComponents = (comps: any[]): any => {
        comps.forEach((component: any) => {
          if (
            component.type === EmbeddedFlowComponentType.TextInput ||
            component.type === EmbeddedFlowComponentType.PasswordInput ||
            component.type === EmbeddedFlowComponentType.EmailInput ||
            component.type === EmbeddedFlowComponentType.Select ||
            component.type === EmbeddedFlowComponentType.DateInput
          ) {
            // Use component.ref (mapped identifier) as the field name instead of component.id
            // This ensures form field names match what the input components use
            const fieldName: any = component.ref || component.id;
            const ruleValidator = buildValidatorFromRules(component.validation);

            fields.push({
              initialValue: '',
              name: fieldName,
              required: component.required || false,
              validator: (value: string) => {
                if (component.required && (!value || value.trim() === '')) {
                  return t('validations.required.field.error');
                }
                // Evaluate declarative validation rules from meta.components[].validation.
                if (ruleValidator && value) {
                  const ruleMessage = ruleValidator(value);
                  if (ruleMessage) {
                    return t(ruleMessage);
                  }
                }
                // Add email validation if it's an email field
                if (
                  (component.type === EmbeddedFlowComponentType.EmailInput || component.variant === 'EMAIL') &&
                  value &&
                  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
                ) {
                  return t('field.email.invalid');
                }

                return null;
              },
            });
          }

          if (component.components && Array.isArray(component.components)) {
            processComponents(component.components);
          }
        });
      };

      processComponents(components);
      return fields;
    },
    [t],
  );

  const formFields: any = useMemo(
    () => ((currentFlow?.data as any)?.components ? extractFormFields((currentFlow!.data as any).components) : []),
    [currentFlow, extractFormFields],
  );

  const form: any = useForm<Record<string, string>>({
    fields: formFields,
    initialValues: {},
    requiredMessage: t('validations.required.field.error'),
    revalidateOnChangeAfterBlur,
    validateOnBlur: true,
    validateOnChange: false,
  });

  const {
    values: formValues,
    touched: touchedFields,
    errors: formErrors,
    isComplete: isFormComplete,
    isValid: isFormValid,
    setValue: setFormValue,
    setTouched: setFormTouched,
    setTouchedFields,
    setErrors: setFormErrors,
    clearErrors: clearFormErrors,
    validateForm,
    touchAllFields,
    reset: resetForm,
  } = form;

  // A custom renderer can expire the step from the client; it holds until the next step response.
  const {expireStep, isStepExpired} = useStepExpiry(currentFlow);

  // Project server-side fieldErrors from the flow response into form state.
  // `setTouchedFields` avoids re-running client-side validation that would wipe
  // server errors when the client rules happen to pass.
  useEffect(() => {
    clearFormErrors();
    const responseFieldErrors: FieldError[] | undefined = (currentFlow?.data as any)?.fieldErrors;
    if (!responseFieldErrors || responseFieldErrors.length === 0) {
      return;
    }
    const errors: Record<string, string> = {};
    const touched: Record<string, boolean> = {};
    for (const fe of responseFieldErrors) {
      if (!(fe.identifier in errors)) {
        errors[fe.identifier] = fe.message;
        touched[fe.identifier] = true;
      }
    }
    setTouchedFields(touched);
    setFormErrors(errors);
  }, [currentFlow, setFormErrors, setTouchedFields, clearFormErrors]);

  /**
   * Setup form fields based on the current flow.
   */
  const setupFormFields: any = useCallback(
    (flowResponse: EmbeddedSignUpFlowResponse) => {
      const fields: any = extractFormFields((flowResponse.data as any)?.components || []);
      const initialValues: Record<string, string> = {};

      fields.forEach((field: any) => {
        initialValues[field.name] = field.initialValue || '';
      });

      resetForm();

      Object.keys(initialValues).forEach((key: any) => {
        setFormValue(key, initialValues[key]);
      });
    },
    [extractFormFields, resetForm, setFormValue],
  );

  /**
   * Determine whether a completed flow finished on a display-only screen.
   * Such a completion must be rendered, not redirected past.
   */
  const isDisplayOnlyCompletion = (response: EmbeddedSignUpFlowResponse): boolean => {
    const data: any = response?.data;
    const components: unknown[] | undefined = data?.components ?? data?.meta?.components;

    return (
      response?.flowStatus === EmbeddedSignUpFlowStatus.Complete &&
      Array.isArray(components) &&
      components.length > 0 &&
      !(response as {assertion?: string})?.assertion &&
      !data?.redirectURL &&
      !(response as any)?.redirectUrl
    );
  };

  /**
   * Handle a completed flow. A flow can complete on a display-only screen; in
   * that case render the screen and skip onComplete so the wrapper does not
   * immediately redirect away from it. Otherwise hand off to onComplete.
   */
  const handleFlowCompletion = (response: EmbeddedSignUpFlowResponse): void => {
    if (isDisplayOnlyCompletion(response)) {
      const normalized: any = normalizeFlowResponseLocal(response);
      setCurrentFlow(normalized);
      setupFormFields(normalized);
      return;
    }

    isFlowCompletedRef.current = true;
    onComplete?.(response);
  };

  /**
   * Handle input value changes.
   * Only updates the value without marking as touched.
   * Touched state is set on blur to avoid premature validation.
   */
  const handleInputChange = (name: string, value: string): void => {
    setFormValue(name, value);
  };

  /**
   * Handle input blur event.
   * Marks the field as touched, which triggers validation.
   */
  const handleInputBlur = (name: string): void => {
    setFormTouched(name, true);
  };

  /**
   * Check if the response contains a redirection URL and perform the redirect if necessary.
   * @param response - The sign-up response
   * @param existingPopup - A popup still open from the previous redirect, navigated instead of opening a new one
   * @returns true if a redirect was performed, false otherwise
   */
  const handleRedirectionIfNeeded = (response: EmbeddedSignUpFlowResponse, existingPopup?: Window): boolean => {
    if (response?.type === EmbeddedSignUpFlowType.Redirection && (response?.data as any)?.redirectURL) {
      /**
       * Open a popup window to handle redirection prompts for social sign-up
       */
      const redirectUrl: any = (response.data as any).redirectURL;
      // The reused popup can still deliver the previous round's callback (a late postMessage, or the old callback URL
      // until the new navigation commits), so only a callback carrying this round's state is accepted.
      const expectedState: string | null = new URL(redirectUrl as string).searchParams.get('state');
      const isThisRound = (state: unknown): boolean => !expectedState || state === expectedState;
      // A chained redirect arrives after an async round trip, with no user activation to open a new popup, so the
      // popup from the previous redirect is navigated instead.
      const reusablePopup: Window | null = existingPopup && !existingPopup.closed ? existingPopup : null;

      if (reusablePopup) {
        reusablePopup.location.href = redirectUrl;
      }

      const popup: Window | null =
        reusablePopup ?? window.open(redirectUrl, 'oauth_popup', 'width=500,height=600,scrollbars=yes,resizable=yes');

      if (!popup) {
        logger.error('Failed to open popup window');
        return false;
      }

      let hasProcessedCallback: any = false; // Prevent multiple processing
      let popupMonitor: ReturnType<typeof setInterval> | null = null;
      let messageHandler: ((event: MessageEvent) => Promise<void>) | null = null;

      /**
       * Clean up event listener and popup monitor
       */
      const cleanup = (): void => {
        if (messageHandler) {
          window.removeEventListener('message', messageHandler);
        }
        if (popupMonitor) {
          clearInterval(popupMonitor);
        }
      };
      cleanupActivePopupRef.current = cleanup;

      /**
       * Continue the flow with the provider's callback, then close the popup, unless a chained REDIRECTION
       * (e.g. the account-linking re-authentication) takes it over.
       */
      const continueWithCode = async (code: string, state: string): Promise<void> => {
        const payload: EmbeddedSignUpFlowRequest = {
          ...(currentFlow?.executionId && {executionId: currentFlow.executionId}),
          inputs: {
            code,
            state,
          },
          ...(challengeTokenRef.current ? {challengeToken: challengeTokenRef.current} : {}),
        };

        try {
          const continueResponse: any = await onSubmit!(payload);
          cleanup();
          await setChallengeToken(
            continueResponse.challengeToken ?? null,
            continueResponse.executionId ?? currentFlow?.executionId,
          );
          onFlowChange?.(continueResponse);

          if (continueResponse.flowStatus === EmbeddedSignUpFlowStatus.Error) {
            handleError(continueResponse);
            onError?.(continueResponse);
          } else if (continueResponse.flowStatus === EmbeddedSignUpFlowStatus.Complete) {
            handleFlowCompletion(continueResponse as EmbeddedSignUpFlowResponse);
          } else if (continueResponse.flowStatus === EmbeddedSignUpFlowStatus.Incomplete) {
            const normalizedContinueResponse: any = normalizeFlowResponseLocal(continueResponse);

            // The provider callback can lead straight into another redirect, so follow it in the same popup.
            if (normalizedContinueResponse?.type === EmbeddedSignUpFlowType.Redirection) {
              if (!handleRedirectionIfNeeded(normalizedContinueResponse, popup)) {
                // Keep the current step rather than showing the redirect as a step of its own.
                popup.close();
                const popupError: Error = new Error(t('errors.signup.popup.failure'));
                handleError(popupError);
                onError?.(popupError);
              }
              return;
            }

            setCurrentFlow(normalizedContinueResponse);
            setupFormFields(normalizedContinueResponse);

            // Display error from INCOMPLETE response
            if (normalizedContinueResponse?.error) {
              handleError(normalizedContinueResponse);
            }
          }
          popup.close();
        } catch (err) {
          handleError(err);
          reportError(err);
          popup.close();
          cleanup();
        }
      };

      /**
       * Add an event listener to the window to capture the message from the popup
       */
      messageHandler = async function messageEventHandler(event: MessageEvent): Promise<void> {
        /**
         * Check if the message is from our popup window
         */
        if (event.source !== popup) {
          return;
        }

        /**
         * Check the origin of the message to ensure it's from a trusted source
         */
        const expectedOrigin: any = afterSignUpUrl ? new URL(afterSignUpUrl).origin : window.location.origin;
        if (event.origin !== expectedOrigin && event.origin !== window.location.origin) {
          return;
        }

        const {code, state} = event.data;

        // The poll may already have picked up this callback.
        if (code && state && isThisRound(state) && !hasProcessedCallback) {
          hasProcessedCallback = true;
          await continueWithCode(code, state);
        }
      };

      window.addEventListener('message', messageHandler);

      /**
       * Monitor popup for closure and URL changes
       */
      popupMonitor = setInterval(async () => {
        try {
          if (popup.closed) {
            cleanup();
            return;
          }

          // Skip if we've already processed a callback
          if (hasProcessedCallback) {
            return;
          }

          // Try to access popup URL to check for callback
          try {
            const popupUrl: any = popup.location.href;

            // Check if we've been redirected to the callback URL
            if (popupUrl && (popupUrl.includes('code=') || popupUrl.includes('error='))) {
              // Parse the URL for OAuth parameters
              const url: any = new URL(popupUrl);
              const code: any = url.searchParams.get('code');
              const state: any = url.searchParams.get('state');
              const error: any = url.searchParams.get('error');

              // Still the previous round's callback page.
              if (!isThisRound(state)) {
                return;
              }

              hasProcessedCallback = true; // Set flag to prevent multiple processing

              if (error) {
                logger.error('OAuth error:');
                popup.close();
                cleanup();
                return;
              }

              if (code && state) {
                await continueWithCode(code, state);
              }
            }
          } catch (e) {
            // Cross-origin error is expected when popup navigates to OAuth provider
            // This is normal and we can ignore it
          }
        } catch (e) {
          logger.error('Error monitoring popup:');
        }
      }, 1000);

      return true;
    }

    return false;
  };

  /**
   * Handle component submission (for buttons outside forms).
   */
  const handleSubmit = async (component: any, data?: Record<string, any>, skipValidation?: boolean): Promise<void> => {
    if (!currentFlow || isFlowCompletedRef.current) {
      return;
    }

    // Only validate for form submit actions, skip for social/trigger actions
    if (!skipValidation) {
      // Mark all fields as touched before validation
      touchAllFields();

      const validation: ReturnType<typeof validateForm> = validateForm();

      if (!validation.isValid) {
        return;
      }
    }

    setIsLoading(true);
    clearFlowRestarted();
    setApiErrorSource(null);
    clearMessages();

    try {
      const composedData: Record<string, any> | undefined = data
        ? composeAffixedInputs(data as Record<string, string>, vendor)
        : undefined;

      // Filter out empty or undefined input values
      const filteredInputs: Record<string, any> = {};
      if (composedData) {
        Object.entries(composedData).forEach(([key, value]: [string, any]) => {
          if (value !== null && value !== undefined && value !== '') {
            filteredInputs[key] = value;
          }
        });
      }

      const payload: EmbeddedSignUpFlowRequest = {
        ...(currentFlow.executionId && {executionId: currentFlow.executionId}),
        ...(component.id && {action: component.id}),
        ...(challengeTokenRef.current ? {challengeToken: challengeTokenRef.current} : {}),
        inputs: filteredInputs,
      };

      const rawResponse: any = await onSubmit!(payload);
      const response: any = normalizeFlowResponseLocal(rawResponse);
      onFlowChange?.(response);

      await setChallengeToken(response.challengeToken ?? null, response.executionId ?? currentFlow.executionId);

      if (response.flowStatus === EmbeddedSignUpFlowStatus.Error) {
        handleError(response);
        onError?.(new Error(extractErrorMessage(response, t)));
        return;
      }

      if (response.flowStatus === EmbeddedSignUpFlowStatus.Complete) {
        handleFlowCompletion(response as EmbeddedSignUpFlowResponse);
        return;
      }

      if (response.flowStatus === EmbeddedSignUpFlowStatus.Incomplete) {
        if (handleRedirectionIfNeeded(response)) {
          return;
        }

        if (response.data?.additionalData?.passkeyCreationOptions) {
          const {passkeyCreationOptions}: any = response.data.additionalData;
          const effectiveExecutionIdForPasskey: any = response.executionId ?? currentFlow?.executionId;

          // Reset passkey processed ref to allow processing
          passkeyProcessedRef.current = false;

          // Set passkey state to trigger the passkey
          setPasskeyState({
            actionId: component.id || 'submit',
            creationOptions: passkeyCreationOptions,
            error: null,
            executionId: effectiveExecutionIdForPasskey,
            isActive: true,
          });
          setIsLoading(false);
          return;
        }
        setCurrentFlow(response);
        setupFormFields(response);

        // Display error from INCOMPLETE response
        // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
        if (response?.error) {
          handleError(response);
        }
      }
    } catch (err) {
      handleError(err);
      reportError(err);
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Handle passkey registration when passkey state becomes active.
   * This effect auto-triggers the browser passkey popup and submits the result.
   */
  useEffect(() => {
    if (!passkeyState.isActive || !passkeyState.creationOptions || !passkeyState.executionId) {
      return;
    }

    // Prevent re-processing
    if (passkeyProcessedRef.current) {
      return;
    }
    passkeyProcessedRef.current = true;

    const performPasskeyRegistration = async (): Promise<void> => {
      let inputs: Record<string, string>;

      try {
        const passkeyResponse: any = await handlePasskeyRegistration(passkeyState.creationOptions!);
        const passkeyResponseObj: any = JSON.parse(passkeyResponse);

        inputs = {
          attestationObject: passkeyResponseObj.response.attestationObject,
          clientDataJSON: passkeyResponseObj.response.clientDataJSON,
          credentialId: passkeyResponseObj.id,
        };
      } catch (error) {
        // The flow is waiting for the passkey, so tell it the prompt failed and show the step it returns.
        inputs = passkeyFailureInputs(error);
      }

      // Submit the passkey response, or the failed prompt, to the server
      const payload: EmbeddedSignUpFlowRequest = {
        executionId: passkeyState.executionId ?? undefined,
        inputs,
        ...(challengeTokenRef.current ? {challengeToken: challengeTokenRef.current} : {}),
      } as any;

      const nextResponse: any = await onSubmit!(payload);
      // The challenge token rotates every step, and the step the flow returns may be submitted next.
      await setChallengeToken(
        nextResponse?.challengeToken ?? null,
        nextResponse?.executionId ?? passkeyState.executionId,
      );
      const processedResponse: any = normalizeFlowResponseLocal(nextResponse);
      onFlowChange?.(processedResponse);

      if (processedResponse.flowStatus === EmbeddedSignUpFlowStatus.Error) {
        handleError(processedResponse);
        onError?.(new Error(extractErrorMessage(processedResponse, t)));
      } else if (processedResponse.flowStatus === EmbeddedSignUpFlowStatus.Complete) {
        handleFlowCompletion(processedResponse as EmbeddedSignUpFlowResponse);
      } else {
        setCurrentFlow(processedResponse);
        setupFormFields(processedResponse);
        if (processedResponse.error) {
          handleError(processedResponse);
        }
      }
    };

    performPasskeyRegistration()
      .then(() => {
        setPasskeyState({actionId: null, creationOptions: null, error: null, executionId: null, isActive: false});
      })
      .catch((error: any) => {
        setPasskeyState((prev: any) => ({...prev, error: error as Error, isActive: false}));
        handleError(error);
        reportError(error);
      });
  }, [passkeyState.isActive, passkeyState.creationOptions, passkeyState.executionId]);

  const containerClasses: any = cx(
    [
      withVendorCSSClassPrefix('signup'),
      withVendorCSSClassPrefix(`signup--${size}`),
      withVendorCSSClassPrefix(`signup--${variant}`),
    ],
    className,
  );

  const inputClasses: any = cx(
    [
      withVendorCSSClassPrefix('signup__input'),
      size === 'small' && withVendorCSSClassPrefix('signup__input--small'),
      size === 'large' && withVendorCSSClassPrefix('signup__input--large'),
    ],
    inputClassName,
  );

  const buttonClasses: any = cx(
    [
      withVendorCSSClassPrefix('signup__button'),
      size === 'small' && withVendorCSSClassPrefix('signup__button--small'),
      size === 'large' && withVendorCSSClassPrefix('signup__button--large'),
    ],
    buttonClassName,
  );

  const errorClasses: any = cx([withVendorCSSClassPrefix('signup__error')], errorClassName);

  const messageClasses: any = cx([withVendorCSSClassPrefix('signup__messages')], messageClassName);

  /**
   * Render form components based on flow data using the factory
   */
  const renderComponents: any = useCallback(
    (components: any[]): ReactElement[] =>
      renderSignUpComponents(
        components,
        formValues,
        touchedFields,
        formErrors,
        isLoading,
        isFormValid,
        resetForm,
        handleInputChange,
        {
          _customRenderers: customRenderers,
          _theme: theme,
          additionalData: currentFlow?.data?.additionalData,
          buttonClassName: buttonClasses,
          inputClassName: inputClasses,
          isFormComplete,
          isTimeoutDisabled: isStepExpired,
          meta,
          onInputBlur: handleInputBlur,
          onStepExpire: expireStep,
          onSubmit: handleSubmit,
          size,
          t,
          variant,
          vendor,
        },
      ),
    [
      currentFlow,
      customRenderers,
      meta,
      t,
      formValues,
      touchedFields,
      formErrors,
      isFormValid,
      isFormComplete,
      isStepExpired,
      expireStep,
      isLoading,
      size,
      theme,
      variant,
      vendor,
      inputClasses,
      buttonClasses,
      handleSubmit,
      handleInputBlur,
    ],
  );

  /**
   * Parse URL parameters to check for OAuth redirect state.
   */
  const getUrlParams = (): any => {
    const urlParams: any = new URL(window?.location?.href ?? '').searchParams;
    return {
      code: urlParams.get('code'),
      error: urlParams.get('error'),
      state: urlParams.get('state'),
    };
  };

  // Initialize the flow on component mount
  useEffect(() => {
    // Skip initialization if we're in an OAuth redirect state.
    const urlParams: any = getUrlParams();
    if (urlParams.code || urlParams.state) {
      return;
    }

    if (isInitialized && isStorageReady && !isFlowInitialized && !initializationAttemptedRef.current) {
      initializationAttemptedRef.current = true;

      (async (): Promise<void> => {
        setIsLoading(true);
        setApiErrorSource(null);
        clearMessages();

        try {
          const payload: any = challengeTokenRef.current ? {challengeToken: challengeTokenRef.current} : undefined;
          const rawResponse: any = await onInitialize?.(payload);
          const response: any = normalizeFlowResponseLocal(rawResponse);

          await setChallengeToken(response.challengeToken ?? null, response.executionId);
          setCurrentFlow(response);
          setIsFlowInitialized(true);
          onFlowChange?.(response);

          // Clean up executionId and applicationId from URL after storing in state
          removeUrlParams('executionId', 'applicationId');

          if (response.flowStatus === EmbeddedSignUpFlowStatus.Error) {
            handleError(response);
            onError?.(new Error(extractErrorMessage(response, t)));
            return;
          }

          if (response.flowStatus === EmbeddedSignUpFlowStatus.Complete) {
            handleFlowCompletion(response as EmbeddedSignUpFlowResponse);
            return;
          }

          if (response.flowStatus === EmbeddedSignUpFlowStatus.Incomplete) {
            setupFormFields(response);

            // Display error from INCOMPLETE response
            // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
            if (response?.error) {
              handleError(response);
            }
          }
        } catch (err) {
          handleError(err);
          reportError(err);
        } finally {
          setIsLoading(false);
        }
      })();
    }
  }, [
    isInitialized,
    isStorageReady,
    isFlowInitialized,
    restartCount,
    onInitialize,
    onComplete,
    onError,
    onFlowChange,
    setupFormFields,
    normalizeFlowResponseLocal,
    afterSignUpUrl,
    t,
  ]);

  /**
   * Starts an expired flow again: clears it, drops the expired execution from the URL so it is not resumed,
   * and runs the mount-time initialization once more.
   */
  const startFlowAgain = (): void => {
    setCurrentFlow(null);
    setApiErrorSource(null);
    clearMessages();
    void setChallengeToken(null, currentFlow?.executionId);
    isFlowCompletedRef.current = false;
    removeUrlParams('executionId');
    initializationAttemptedRef.current = false;
    setIsFlowInitialized(false);
    setRestartCount((count: number) => count + 1);
  };

  // If render props are provided, use them
  if (children) {
    const renderProps: BaseSignUpRenderProps = {
      additionalData: currentFlow?.data?.additionalData ?? {},
      components: (currentFlow?.data as any)?.components || [],
      error: apiError,
      fieldErrors: formErrors,
      handleInputChange,
      flowExpiryRedirect,
      handleSubmit,
      isFlowExpired,
      isFlowRestarted,
      isLoading,
      isValid: isFormValid,
      messages: flowMessages || [],
      subtitle: flowSubtitle || t('signup.subheading'),
      title: flowTitle || t('signup.heading'),
      touched: touchedFields,
      validateForm: () => {
        const result: any = validateForm();
        return {fieldErrors: result.errors, isValid: result.isValid};
      },
      values: formValues,
    };

    return (
      <div id={id} className={containerClasses}>
        {children(renderProps)}
      </div>
    );
  }

  if (isFlowExpired) {
    return (
      <CardPrimitive id={id} className={cx(containerClasses, styles.card)} variant={variant}>
        <CardPrimitive.Content>
          <FlowExpired redirect={flowExpiryRedirect} onRestart={restartsInPlace ? restartFlow : undefined} />
        </CardPrimitive.Content>
      </CardPrimitive>
    );
  }

  if (!isFlowInitialized && isLoading) {
    return (
      <CardPrimitive id={id} className={cx(containerClasses, styles.card)} variant={variant}>
        <CardPrimitive.Content>
          <div className={styles.loadingContainer}>
            <Spinner size="medium" />
          </div>
        </CardPrimitive.Content>
      </CardPrimitive>
    );
  }

  if (!currentFlow) {
    return (
      <CardPrimitive id={id} className={cx(containerClasses, styles.card)} variant={variant}>
        <CardPrimitive.Content>
          <AlertPrimitive variant="error" className={errorClasses}>
            <AlertPrimitive.Title>{t('errors.heading')}</AlertPrimitive.Title>
            <AlertPrimitive.Description>{t('errors.signup.flow.initialization.failure')}</AlertPrimitive.Description>
          </AlertPrimitive>
        </CardPrimitive.Content>
      </CardPrimitive>
    );
  }

  // Extract heading and subheading components and filter them from the main components
  const componentsToRender: any = (currentFlow.data as any)?.components || [];
  const {title, subtitle, componentsWithoutHeadings} = getAuthComponentHeadings(
    componentsToRender,
    flowTitle,
    flowSubtitle,
    t('signup.heading'),
    t('signup.subheading'),
  );

  return (
    <CardPrimitive id={id} className={cx(containerClasses, styles.card)} variant={variant}>
      {(showTitle || showSubtitle) && (
        <CardPrimitive.Header className={styles.header}>
          {showTitle && (
            <CardPrimitive.Title level={2} className={styles.title}>
              {title}
            </CardPrimitive.Title>
          )}
          {showSubtitle && (
            <Typography variant="body1" className={styles.subtitle}>
              {subtitle}
            </Typography>
          )}
        </CardPrimitive.Header>
      )}
      <CardPrimitive.Content>
        {isFlowRestarted && (
          <div className={styles.flowMessagesContainer}>
            <AlertPrimitive variant="info" className={cx(styles.flowMessageItem, messageClasses)}>
              <AlertPrimitive.Description>{t('flow.expired.restarted')}</AlertPrimitive.Description>
            </AlertPrimitive>
          </div>
        )}
        {externalError && (
          <div className={styles.flowMessagesContainer}>
            <AlertPrimitive variant="error" className={cx(styles.flowMessageItem, messageClasses)}>
              <AlertPrimitive.Description>{externalError.message}</AlertPrimitive.Description>
            </AlertPrimitive>
          </div>
        )}
        {flowMessages && flowMessages.length > 0 && (
          <div className={styles.flowMessagesContainer}>
            {flowMessages.map((message: any, index: number) => (
              <AlertPrimitive
                key={message.id || index}
                variant={message.type?.toLowerCase() === 'error' ? 'error' : 'info'}
                className={cx(styles.flowMessageItem, messageClasses)}
              >
                <AlertPrimitive.Description>{message.message}</AlertPrimitive.Description>
              </AlertPrimitive>
            ))}
          </div>
        )}
        <div className={styles.contentContainer}>
          {componentsWithoutHeadings && componentsWithoutHeadings.length > 0 ? (
            renderComponents(componentsWithoutHeadings)
          ) : (
            <AlertPrimitive variant="warning">
              <Typography variant="body1">{t('errors.signup.components.not.available')}</Typography>
            </AlertPrimitive>
          )}
        </div>
      </CardPrimitive.Content>
    </CardPrimitive>
  );
};

/**
 * BaseSignUp component that provides embedded sign-up flow for ThunderIDV2.
 * This component handles both the presentation layer and sign-up flow logic.
 * It accepts API functions as props to maintain framework independence.
 */
const BaseSignUp: FC<BaseSignUpProps> = ({preferences, showLogo = true, ...rest}: BaseSignUpProps): ReactElement => {
  const {theme, colorScheme} = useTheme();
  const styles: any = useStyles(theme, colorScheme);

  const content: ReactElement = (
    <div>
      {showLogo && (
        <div className={styles.logoContainer}>
          <Logo size="large" />
        </div>
      )}
      <FlowProvider>
        <BaseSignUpContent showLogo={showLogo} {...rest} />
      </FlowProvider>
    </div>
  );

  if (!preferences) return content;

  return <ComponentPreferencesContext.Provider value={preferences}>{content}</ComponentPreferencesContext.Provider>;
};

export default BaseSignUp;
