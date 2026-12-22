// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {EmbeddedFlowComponent, ThunderIDRuntimeError} from '@thunderid/browser';
import {flushPromises, mount} from '@vue/test-utils';
import {afterEach, beforeEach, describe, expect, it, vi, type Mock} from 'vitest';
import {defineComponent, h, nextTick, ref, type Ref, type VNode} from 'vue';
import {renderSignInComponents, renderVerificationComponents} from '../../../components/auth/flow/AuthOptionFactory';
import BaseSignIn from '../../../components/auth/sign-in/BaseSignIn';
import SignIn, {type SignInRenderProps} from '../../../components/auth/sign-in/SignIn';
import {FLOW_KEY, FLOW_META_KEY, I18N_KEY, THUNDERID_KEY} from '../../../keys';

const mockGetFlowMeta: Mock = vi.fn(() => Promise.reject(new Error('no metadata')));

const mockHandlePasskeyAuthentication: Mock = vi.fn();

const mockNavigate: Mock = vi.fn();

vi.mock('../../../utils/passkey', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  handlePasskeyAuthentication: (...args: unknown[]): unknown => mockHandlePasskeyAuthentication(...args),
}));

vi.mock('@thunderid/browser', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  getFlowMeta: (...args: unknown[]): unknown => mockGetFlowMeta(...args),
  navigate: (...args: unknown[]): unknown => mockNavigate(...args),
}));

describe('BaseSignIn', () => {
  it('clears only the edited field server error so corrected fields can be submitted', async () => {
    const wrapper = mount(BaseSignIn, {
      global: {
        provide: {
          [FLOW_KEY as symbol]: {
            addMessage: vi.fn(),
            clearMessages: vi.fn(),
            messages: ref([]),
            subtitle: ref(null),
            title: ref(null),
          },
          [FLOW_META_KEY as symbol]: {meta: ref(null)},
          [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
        },
      },
      props: {
        components: [
          {id: 'username', ref: 'username', required: true, type: 'TEXT_INPUT'},
          {id: 'email', ref: 'email', required: true, type: 'EMAIL_INPUT'},
        ],
        serverFieldErrors: [
          {identifier: 'username', message: 'Username rejected'},
          {identifier: 'email', message: 'Email rejected'},
        ],
      },
      slots: {
        default: (props: {
          fieldErrors: Record<string, string>;
          handleInputChange: (name: string, value: string) => void;
          isValid: boolean;
        }) =>
          h('div', [
            h('input', {
              onInput: (event: Event) => props.handleInputChange('username', (event.target as HTMLInputElement).value),
            }),
            h('input', {
              onInput: (event: Event) => props.handleInputChange('email', (event.target as HTMLInputElement).value),
            }),
            h('p', {id: 'username-error'}, props.fieldErrors['username'] ?? ''),
            h('p', {id: 'email-error'}, props.fieldErrors['email'] ?? ''),
            h('button', {disabled: !props.isValid}, 'Continue'),
          ]),
      },
    });

    expect(wrapper.get('#username-error').text()).toBe('Username rejected');
    expect(wrapper.get('#email-error').text()).toBe('Email rejected');
    expect(wrapper.get('button').attributes('disabled')).toBeDefined();

    await wrapper.findAll('input')[0].setValue('corrected');
    expect(wrapper.get('#username-error').text()).toBe('');
    expect(wrapper.get('#email-error').text()).toBe('Email rejected');
    expect(wrapper.get('button').attributes('disabled')).toBeDefined();

    await wrapper.findAll('input')[1].setValue('ada@example.com');
    expect(wrapper.get('#email-error').text()).toBe('');
    expect(wrapper.get('button').attributes('disabled')).toBeUndefined();
  });

  it('translates a server field error key, and again when the language changes', async () => {
    const translations: Record<string, Record<string, string>> = {
      'en-US': {'validation.pattern.invalid': 'This value does not match the required format.'},
      'fr-FR': {'validation.pattern.invalid': 'Cette valeur ne correspond pas au format requis.'},
    };
    const language: Ref<string> = ref('en-US');
    const wrapper = mount(BaseSignIn, {
      global: {
        provide: {
          [FLOW_KEY as symbol]: {
            addMessage: vi.fn(),
            clearMessages: vi.fn(),
            messages: ref([]),
            subtitle: ref(null),
            title: ref(null),
          },
          [FLOW_META_KEY as symbol]: {meta: ref(null)},
          [I18N_KEY as symbol]: {
            currentLanguage: language,
            t: (key: string): string => translations[language.value][key] ?? key,
          },
        },
      },
      props: {
        components: [{id: 'mobile', ref: 'mobile', type: 'TEXT_INPUT'}],
        serverFieldErrors: [{identifier: 'mobile', message: 'validation.pattern.invalid'}],
      },
      slots: {
        default: (props: {fieldErrors: Record<string, string>}) =>
          h('p', {id: 'mobile-error'}, props.fieldErrors['mobile'] ?? ''),
      },
    });

    expect(wrapper.get('#mobile-error').text()).toBe('This value does not match the required format.');

    language.value = 'fr-FR';
    await nextTick();

    expect(wrapper.get('#mobile-error').text()).toBe('Cette valeur ne correspond pas au format requis.');
  });

  describe('when a step comes back', () => {
    const mobileStep = (type = 'TEXT_INPUT'): EmbeddedFlowComponent[] =>
      [{id: 'mobile', ref: 'mobile', required: true, type}] as EmbeddedFlowComponent[];

    const mountMobileStep = (type = 'TEXT_INPUT') =>
      mount(BaseSignIn, {
        global: {
          provide: {
            [FLOW_KEY as symbol]: {
              addMessage: vi.fn(),
              clearMessages: vi.fn(),
              messages: ref([]),
              subtitle: ref(null),
              title: ref(null),
            },
            [FLOW_META_KEY as symbol]: {meta: ref(null)},
            [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
          },
        },
        props: {components: mobileStep(type)},
        slots: {
          default: (props: {
            fieldErrors: Record<string, string>;
            handleInputChange: (name: string, value: string) => void;
            values: Record<string, string>;
          }) =>
            h('div', [
              h('input', {
                onInput: (event: Event) => props.handleInputChange('mobile', (event.target as HTMLInputElement).value),
                value: props.values['mobile'],
              }),
              h('p', {id: 'mobile-error'}, props.fieldErrors['mobile'] ?? ''),
            ]),
        },
      });

    it.each(['TEXT_INPUT', 'PHONE_INPUT', 'OTP_INPUT'])(
      'keeps the %s value and shows the message when the server refused an input',
      async (type: string) => {
        const wrapper = mountMobileStep(type);
        await wrapper.get('input').setValue('555 0100');

        await wrapper.setProps({
          components: mobileStep(type),
          serverFieldErrors: [{identifier: 'mobile', message: 'Enter the number with the country code.'}],
        });

        expect((wrapper.get('input').element as HTMLInputElement).value).toBe('555 0100');
        expect(wrapper.get('#mobile-error').text()).toBe('Enter the number with the country code.');
      },
    );

    it('keeps the configured value of a field named like an Object property', () => {
      const field = 'constructor';
      const wrapper = mount(BaseSignIn, {
        global: {
          provide: {
            [FLOW_KEY as symbol]: {
              addMessage: vi.fn(),
              clearMessages: vi.fn(),
              messages: ref([]),
              subtitle: ref(null),
              title: ref(null),
            },
            [FLOW_META_KEY as symbol]: {meta: ref(null)},
            [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
          },
        },
        props: {
          components: [{id: field, ref: field, type: 'TEXT_INPUT'}] as EmbeddedFlowComponent[],
          initialValues: {[field]: 'start'},
          serverFieldErrors: [{identifier: field, message: 'Rejected'}],
        },
        slots: {
          default: (props: {fieldErrors: Record<string, string>; values: Record<string, unknown>}) =>
            h('div', [
              h('p', {id: 'value'}, String(props.values[field])),
              h('p', {id: 'error'}, props.fieldErrors[field] ?? ''),
            ]),
        },
      });

      expect(wrapper.get('#value').text()).toBe('start');
      expect(wrapper.get('#error').text()).toBe('Rejected');
    });

    it.each(['TEXT_INPUT', 'PHONE_INPUT', 'OTP_INPUT'])(
      'clears the %s value on a new step with no field errors',
      async (type: string) => {
        const wrapper = mountMobileStep(type);
        await wrapper.get('input').setValue('555 0100');

        await wrapper.setProps({components: mobileStep(type), serverFieldErrors: null});

        expect((wrapper.get('input').element as HTMLInputElement).value).toBe('');
        expect(wrapper.get('#mobile-error').text()).toBe('');
      },
    );
  });

  it('applies semantic colors from server-provided flow text', () => {
    const wrapper = mount(BaseSignIn, {
      global: {
        provide: {
          [FLOW_KEY as symbol]: {
            addMessage: vi.fn(),
            clearMessages: vi.fn(),
            messages: ref([]),
            subtitle: ref(null),
            title: ref(null),
          },
          [FLOW_META_KEY as symbol]: {meta: ref(null)},
          [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
        },
      },
      props: {
        components: [
          {color: 'SUCCESS', id: 'success-title', label: 'Device authorized', type: 'TEXT', variant: 'HEADING_1'},
        ],
      },
    });

    expect(wrapper.get('#success-title').element.getAttribute('style')).toContain(
      'color: var(--thunderid-color-success-main)',
    );
  });

  it('exposes the step additionalData to the default slot', () => {
    const slot: Mock = vi.fn(() => []);
    mount(BaseSignIn, {
      global: {
        provide: {
          [FLOW_KEY as symbol]: {
            addMessage: vi.fn(),
            clearMessages: vi.fn(),
            messages: ref([]),
            subtitle: ref(null),
            title: ref(null),
          },
          [FLOW_META_KEY as symbol]: {meta: ref(null)},
          [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
        },
      },
      props: {additionalData: {linkingPromptDetails: '[]'}, components: []},
      slots: {default: slot},
    });

    expect(slot).toHaveBeenLastCalledWith(expect.objectContaining({additionalData: {linkingPromptDetails: '[]'}}));
  });
});

describe('SignIn', () => {
  it('reports a missing applicationId through the error event and slot without an unhandled rejection', async () => {
    const unhandled: Mock = vi.fn((event: PromiseRejectionEvent) => event.preventDefault());
    window.addEventListener('unhandledrejection', unhandled);

    const isInitialized = ref(false);
    const signIn: Mock = vi.fn();
    const slot: Mock = vi.fn(() => []);

    const wrapper = mount(SignIn, {
      global: {
        provide: {
          [THUNDERID_KEY as symbol]: {
            applicationId: undefined,
            getStorageManager: () => null,
            isInitialized,
            isLoading: ref(false),
            signIn,
            vendor: 'thunderid',
          },
          [FLOW_META_KEY as symbol]: {meta: ref(null)},
          [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
        },
      },
      slots: {default: slot},
    });

    isInitialized.value = true;
    await flushPromises();
    await new Promise((resolve: (value: unknown) => void) => {
      setTimeout(resolve, 0);
    });

    window.removeEventListener('unhandledrejection', unhandled);

    expect(signIn).not.toHaveBeenCalled();
    expect(wrapper.emitted('error')?.[0]?.[0]).toBeInstanceOf(ThunderIDRuntimeError);
    expect(slot).toHaveBeenLastCalledWith(expect.objectContaining({error: expect.any(ThunderIDRuntimeError)}));
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('translates a server error again when the language changes', async () => {
    const translations: Record<string, Record<string, string>> = {
      'en-US': {invalid_individual_id: 'Invalid individual ID'},
      'fr-FR': {invalid_individual_id: 'Identifiant individuel invalide'},
    };
    const language: Ref<string> = ref('en-US');
    const isInitialized = ref(false);
    const signIn: Mock = vi.fn().mockResolvedValue({
      error: {code: 'invalid_individual_id', message: {defaultValue: 'Invalid', key: 'invalid_individual_id'}},
      flowStatus: 'ERROR',
    });
    const slot: Mock<(props: SignInRenderProps) => never[]> = vi.fn(() => []);

    const wrapper = mount(SignIn, {
      global: {
        provide: {
          [THUNDERID_KEY as symbol]: {
            applicationId: 'app-1',
            getStorageManager: () => null,
            isInitialized,
            isLoading: ref(false),
            signIn,
            vendor: 'thunderid',
          },
          [FLOW_META_KEY as symbol]: {meta: ref(null)},
          [I18N_KEY as symbol]: {
            currentLanguage: language,
            t: (key: string): string => translations[language.value][key] ?? key,
          },
        },
      },
      slots: {default: slot},
    });

    isInitialized.value = true;
    await flushPromises();

    expect(slot.mock.lastCall?.[0].error?.message).toBe('Invalid individual ID');

    language.value = 'fr-FR';
    await nextTick();

    expect(slot.mock.lastCall?.[0].error?.message).toBe('Identifiant individuel invalide');
    expect(wrapper.emitted('error')).toHaveLength(1);
  });

  it('tells the flow a failed passkey prompt and shows the step the flow returns', async () => {
    mockHandlePasskeyAuthentication.mockRejectedValue(
      new ThunderIDRuntimeError('Passkey authentication failed.', 'browser-webauthn-authentication-error', 'browser'),
    );
    const isInitialized = ref(false);
    const signInStep: Record<string, unknown> = {
      data: {meta: {components: [{eventType: 'TRIGGER', id: 'action_passkey', label: 'Passkey', type: 'ACTION'}]}},
      executionId: 'exec-1',
      flowStatus: 'INCOMPLETE',
      type: 'VIEW',
    };
    const signIn: Mock = vi
      .fn()
      .mockResolvedValueOnce(signInStep)
      .mockResolvedValueOnce({
        data: {additionalData: {passkeyChallenge: '{"challenge":"Y2hhbGxlbmdl"}'}},
        executionId: 'exec-1',
        flowStatus: 'INCOMPLETE',
        type: 'VIEW',
      })
      .mockResolvedValueOnce({
        ...signInStep,
        error: {code: 'FET-1019', message: {defaultValue: 'Passkey authentication failed', key: 'passkey_failed'}},
      });
    const slot: Mock<(props: SignInRenderProps) => never[]> = vi.fn(() => []);

    mount(SignIn, {
      global: {
        provide: {
          [THUNDERID_KEY as symbol]: {
            applicationId: 'app-1',
            getStorageManager: () => null,
            isInitialized,
            isLoading: ref(false),
            signIn,
            vendor: 'thunderid',
          },
          [FLOW_META_KEY as symbol]: {meta: ref(null)},
          [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
        },
      },
      slots: {default: slot},
    });

    isInitialized.value = true;
    await flushPromises();
    await slot.mock.lastCall?.[0].onSubmit({executionId: 'exec-1', inputs: {}});
    await flushPromises();

    expect(signIn).toHaveBeenCalledTimes(3);
    expect(signIn.mock.calls[2][0]).toMatchObject({
      executionId: 'exec-1',
      inputs: {passkeyError: 'browser-webauthn-authentication-error'},
    });
    expect(slot.mock.lastCall?.[0].error?.message).toBe('Passkey authentication failed');
  });

  describe('federated redirect', () => {
    const redirectURL = 'https://idp.example.com/authorize?state=server-state';
    const redirectStep: Record<string, unknown> = {
      challengeToken: 'challenge-2',
      data: {redirectURL},
      executionId: 'exec-1',
      flowStatus: 'INCOMPLETE',
      type: 'REDIRECTION',
    };
    const setFlowChallengeToken: Mock = vi.fn(() => Promise.resolve());
    const storageManager: Record<string, Mock> = {
      getFlowChallengeToken: vi.fn((executionId: string) =>
        Promise.resolve(executionId === 'exec-1' ? 'challenge-2' : undefined),
      ),
      removeFlowAuthId: vi.fn(() => Promise.resolve()),
      setFlowAuthId: vi.fn(() => Promise.resolve()),
      setFlowChallengeToken,
    };

    const mountWith = (signIn: Mock, isInitialized: Ref<boolean>): ReturnType<typeof mount> =>
      mount(SignIn, {
        global: {
          provide: {
            [THUNDERID_KEY as symbol]: {
              applicationId: 'app-1',
              getStorageManager: () => storageManager,
              isInitialized,
              isLoading: ref(false),
              signIn,
              vendor: 'thunderid',
            },
            [FLOW_META_KEY as symbol]: {meta: ref(null)},
            [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
          },
        },
        slots: {default: () => []},
      });

    beforeEach(() => {
      sessionStorage.clear();
      vi.clearAllMocks();
    });

    afterEach(() => {
      sessionStorage.clear();
      window.history.replaceState({}, '', window.location.pathname);
    });

    it('stores the challenge token when the first step redirects', async () => {
      const isInitialized = ref(false);
      mountWith(vi.fn().mockResolvedValue(redirectStep), isInitialized);

      isInitialized.value = true;
      await flushPromises();

      expect(mockNavigate).toHaveBeenCalledWith(redirectURL);
      expect(setFlowChallengeToken).toHaveBeenCalledWith('exec-1', 'challenge-2');
    });

    it('stores the challenge token when a submitted step redirects', async () => {
      const isInitialized = ref(false);
      const signIn: Mock = vi
        .fn()
        .mockResolvedValueOnce({
          challengeToken: 'challenge-1',
          data: {meta: {components: [{eventType: 'TRIGGER', id: 'idp', label: 'IdP', type: 'ACTION'}]}},
          executionId: 'exec-1',
          flowStatus: 'INCOMPLETE',
          type: 'VIEW',
        })
        .mockResolvedValueOnce(redirectStep);
      const slot: Mock<(props: SignInRenderProps) => never[]> = vi.fn(() => []);
      mount(SignIn, {
        global: {
          provide: {
            [THUNDERID_KEY as symbol]: {
              applicationId: 'app-1',
              getStorageManager: () => storageManager,
              isInitialized,
              isLoading: ref(false),
              signIn,
              vendor: 'thunderid',
            },
            [FLOW_META_KEY as symbol]: {meta: ref(null)},
            [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: (key: string): string => key},
          },
        },
        slots: {default: slot},
      });

      isInitialized.value = true;
      await flushPromises();
      await slot.mock.lastCall?.[0].onSubmit({action: 'idp', inputs: {}});

      // The token of the step on screen, not the one the storage holds.
      expect(signIn).toHaveBeenLastCalledWith(expect.objectContaining({challengeToken: 'challenge-1'}));

      expect(mockNavigate).toHaveBeenCalledWith(redirectURL);
      expect(setFlowChallengeToken).toHaveBeenLastCalledWith('exec-1', 'challenge-2');
    });

    it('sends the stored challenge token with the callback code', async () => {
      sessionStorage.setItem('thunderid_execution_id', 'exec-1');
      window.history.replaceState({}, '', `${window.location.pathname}?code=code-1&state=server-state`);
      const signIn: Mock = vi.fn().mockResolvedValue({executionId: 'exec-1', flowStatus: 'COMPLETE'});

      // Already initialized, as after a navigation from the callback route within the application.
      mountWith(signIn, ref(true));
      await flushPromises();

      expect(signIn).toHaveBeenCalledWith(
        expect.objectContaining({
          challengeToken: 'challenge-2',
          executionId: 'exec-1',
          inputs: {code: 'code-1', state: 'server-state'},
        }),
      );
      expect(setFlowChallengeToken).toHaveBeenLastCalledWith('exec-1', null);
    });

    it.each(['?error=access_denied', '?code=code-1'])(
      'drops the token of the flow when the provider returns %s',
      async (search: string) => {
        sessionStorage.setItem('thunderid_execution_id', 'exec-1');
        window.history.replaceState({}, '', `${window.location.pathname}${search}`);
        const signIn: Mock = vi.fn();

        mountWith(signIn, ref(true));
        await flushPromises();

        expect(signIn).not.toHaveBeenCalled();
        expect(setFlowChallengeToken).toHaveBeenCalledWith('exec-1', null);
        expect(storageManager['removeFlowAuthId']).toHaveBeenCalledWith('exec-1');
      },
    );
  });

  describe('server field errors', () => {
    const mobileStep: Record<string, unknown> = {
      data: {
        meta: {
          components: [
            {id: 'mobile', ref: 'mobile', required: true, type: 'TEXT_INPUT'},
            {eventType: 'SUBMIT', id: 'action_continue', label: 'Continue', type: 'ACTION'},
          ],
        },
      },
      executionId: 'exec-1',
      flowStatus: 'INCOMPLETE',
      type: 'VIEW',
    };
    const refusedMobileStep: Record<string, unknown> = {
      ...mobileStep,
      data: {
        ...(mobileStep['data'] as Record<string, unknown>),
        fieldErrors: [
          {identifier: 'mobile', message: 'Enter the number with the country code.'},
          {identifier: 'mobile', message: 'A second rule failed.'},
        ],
      },
    };

    const mountSignIn = (
      signIn: Mock,
      slots?: Record<string, unknown>,
      t: (key: string) => string = (key: string): string => key,
    ) => {
      const isInitialized = ref(false);
      const wrapper = mount(SignIn, {
        global: {
          provide: {
            [THUNDERID_KEY as symbol]: {
              applicationId: 'app-1',
              getStorageManager: () => null,
              isInitialized,
              isLoading: ref(false),
              signIn,
              vendor: 'thunderid',
            },
            [FLOW_KEY as symbol]: {
              addMessage: vi.fn(),
              clearMessages: vi.fn(),
              messages: ref([]),
              subtitle: ref(null),
              title: ref(null),
            },
            [FLOW_META_KEY as symbol]: {meta: ref(null)},
            [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t},
          },
        },
        ...(slots ? {slots} : {}),
      });
      isInitialized.value = true;
      return wrapper;
    };

    it('gives the default slot one message per refused field, and clears them on the next submit', async () => {
      const signIn: Mock = vi
        .fn()
        .mockResolvedValueOnce(mobileStep)
        .mockResolvedValueOnce(refusedMobileStep)
        .mockResolvedValueOnce(mobileStep);
      const slot: Mock<(props: SignInRenderProps) => never[]> = vi.fn(() => []);
      mountSignIn(signIn, {default: slot});
      await flushPromises();

      expect(slot.mock.lastCall?.[0].fieldErrors).toEqual({});

      await slot.mock.lastCall?.[0].onSubmit({action: 'action_continue', inputs: {mobile: '555 0100'}});
      await flushPromises();

      expect(slot.mock.lastCall?.[0].fieldErrors).toEqual({mobile: 'Enter the number with the country code.'});

      await slot.mock.lastCall?.[0].onSubmit({action: 'action_continue', inputs: {mobile: '+15550100'}});
      await flushPromises();

      expect(slot.mock.lastCall?.[0].fieldErrors).toEqual({});
    });

    it('translates the messages it gives the default slot', async () => {
      const signIn: Mock = vi
        .fn()
        .mockResolvedValueOnce(mobileStep)
        .mockResolvedValueOnce({
          ...refusedMobileStep,
          data: {
            ...(mobileStep['data'] as Record<string, unknown>),
            fieldErrors: [{identifier: 'mobile', message: 'validation.pattern.invalid'}],
          },
        });
      const translations: Record<string, string> = {
        'validation.pattern.invalid': 'This value does not match the required format.',
      };
      const slot: Mock<(props: SignInRenderProps) => never[]> = vi.fn(() => []);
      mountSignIn(signIn, {default: slot}, (key: string): string => translations[key] ?? key);
      await flushPromises();

      await slot.mock.lastCall?.[0].onSubmit({action: 'action_continue', inputs: {mobile: '555 0100'}});
      await flushPromises();

      expect(slot.mock.lastCall?.[0].fieldErrors).toEqual({mobile: 'This value does not match the required format.'});
    });

    it('gives a field named like an Object property its own message', async () => {
      const signIn: Mock = vi
        .fn()
        .mockResolvedValueOnce(mobileStep)
        .mockResolvedValueOnce({
          ...refusedMobileStep,
          data: {
            ...(mobileStep['data'] as Record<string, unknown>),
            fieldErrors: [{identifier: 'constructor', message: 'Rejected'}],
          },
        });
      const slot: Mock<(props: SignInRenderProps) => never[]> = vi.fn(() => []);
      mountSignIn(signIn, {default: slot});
      await flushPromises();

      await slot.mock.lastCall?.[0].onSubmit({action: 'action_continue', inputs: {mobile: '555 0100'}});
      await flushPromises();

      expect(slot.mock.lastCall?.[0].fieldErrors['constructor']).toBe('Rejected');
    });

    it('passes the field errors to the default UI', async () => {
      const signIn: Mock = vi.fn().mockResolvedValueOnce(mobileStep).mockResolvedValueOnce(refusedMobileStep);
      const wrapper = mountSignIn(signIn);
      await flushPromises();

      const base = wrapper.findComponent(BaseSignIn);
      expect(base.props('serverFieldErrors')).toBeNull();

      await (base.props('onSubmit') as (payload: Record<string, unknown>) => Promise<void>)({
        action: 'action_continue',
        inputs: {mobile: '555 0100'},
      });
      await flushPromises();

      expect(wrapper.findComponent(BaseSignIn).props('serverFieldErrors')).toEqual(
        (refusedMobileStep['data'] as Record<string, unknown>)['fieldErrors'],
      );
    });
  });
});

describe('AuthOptionFactory RESEND', () => {
  const resend: EmbeddedFlowComponent = {
    eventType: 'SUBMIT',
    id: 'action_resend',
    label: 'Resend code',
    type: 'RESEND',
  } as EmbeddedFlowComponent;

  const codeBlock = (withResend: boolean): EmbeddedFlowComponent =>
    ({
      components: [
        {id: 'input_otp', label: 'Code', ref: 'otp', required: true, type: 'OTP_INPUT'},
        {eventType: 'SUBMIT', id: 'action_verify', label: 'Verify', type: 'ACTION', variant: 'PRIMARY'},
        ...(withResend ? [resend] : []),
      ],
      id: 'block_otp',
      type: 'BLOCK',
    }) as EmbeddedFlowComponent;

  const renderHtml = (render: typeof renderSignInComponents, withResend: boolean): string => {
    const nodes: VNode[] = render(
      [codeBlock(withResend)],
      {},
      {},
      {},
      false,
      false,
      () => undefined,
      () => undefined,
      {onSubmit: vi.fn()},
    );
    return mount(defineComponent({render: (): VNode => h('div', nodes)})).html();
  };

  it('is skipped by sign-in, which renders the step as if it had no resend', () => {
    const html: string = renderHtml(renderSignInComponents, true);

    expect(html).not.toContain('Resend code');
    expect(html).toBe(renderHtml(renderSignInComponents, false));
  });

  it('is rendered for attribute verification', () => {
    expect(renderHtml(renderVerificationComponents, true)).toContain('Resend code');
  });
});
