// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, @typescript-eslint/no-explicit-any, @typescript-eslint/explicit-function-return-type */

import {beforeEach, describe, expect, it, vi} from 'vitest';
import {effectScope, nextTick, ref, type VNode} from 'vue';

const signIn = vi.fn();

vi.mock('@thunderid/browser', () => ({
  ConsentConstants: {},
  EmbeddedFlowType: {Authentication: 'AUTHENTICATION'},
  EmbeddedSignInFlowStatus: {Complete: 'COMPLETE', Error: 'ERROR'},
  EmbeddedSignInFlowType: {Redirection: 'REDIRECTION'},
  resolveFieldErrorMessage: (message: string, {t}: {t: (key: string) => string}) => t(message),
  ThunderIDRuntimeError: class ThunderIDRuntimeError extends Error {},
}));

vi.mock('@thunderid/vue', () => ({
  BaseSignIn: {name: 'BaseSignIn'},
  extractErrorMessage: vi.fn(() => 'error'),
  handlePasskeyAuthentication: vi.fn(),
  handlePasskeyRegistration: vi.fn(),
  initiateOAuthRedirect: vi.fn(),
  normalizeFlowResponse: vi.fn(() => ({components: [], executionId: 'exec-1'})),
  useFlowExpiryHandling: () => ({
    clearFlowRestarted: vi.fn(),
    expireFlow: vi.fn(),
    flowExpiryRedirect: ref(null),
    isFlowExpired: ref(false),
    isFlowRestarted: ref(false),
    restartFlow: vi.fn(),
    restartsInPlace: ref(true),
  }),
  useFlowMeta: () => ({meta: ref(null)}),
  useI18n: () => ({
    t: (key: string) => ({'validation.pattern.invalid': 'This value does not match the required format.'})[key] ?? key,
  }),
  useOAuthCallback: vi.fn(),
}));

vi.mock('#imports', () => ({
  useThunderID: () => ({
    afterSignInUrl: '/',
    applicationId: 'app-1',
    getStorageManager: undefined,
    isInitialized: ref(true),
    isLoading: ref(false),
    scopes: undefined,
    signIn,
    vendor: 'thunderid',
  }),
}));

const {default: SignIn} = await import('../../src/runtime/components/auth/SignIn');

const mobileStep = {executionId: 'exec-1', flowStatus: 'INCOMPLETE'};
const fieldErrors = [
  {identifier: 'mobile', message: 'Enter the number with the country code.'},
  {identifier: 'mobile', message: 'A second rule failed.'},
];
const refusedMobileStep = {...mobileStep, data: {fieldErrors}};

const settle = async () => {
  await nextTick();
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
};

const setUp = (slots: Record<string, unknown>) => {
  const scope = effectScope();
  const render = scope.run(() =>
    (SignIn as any).setup({className: '', size: 'medium', variant: 'outlined'}, {
      attrs: {},
      emit: vi.fn(),
      slots,
    } as any),
  ) as () => VNode;
  return {render, scope};
};

describe('SignIn (Nuxt) server field errors', () => {
  beforeEach(() => {
    signIn.mockReset();
  });

  it('gives the default slot one message per refused field, and clears them on the next submit', async () => {
    signIn.mockResolvedValueOnce(mobileStep).mockResolvedValueOnce(refusedMobileStep).mockResolvedValueOnce(mobileStep);
    const slot = vi.fn(() => []);
    const {render, scope} = setUp({default: slot});
    await settle();

    render();
    expect((slot.mock.lastCall as any)[0].fieldErrors).toEqual({});

    await (slot.mock.lastCall as any)[0].onSubmit({action: 'action_continue', inputs: {mobile: '555 0100'}});
    render();
    expect((slot.mock.lastCall as any)[0].fieldErrors).toEqual({mobile: 'Enter the number with the country code.'});

    await (slot.mock.lastCall as any)[0].onSubmit({action: 'action_continue', inputs: {mobile: '+15550100'}});
    render();
    expect((slot.mock.lastCall as any)[0].fieldErrors).toEqual({});

    scope.stop();
  });

  it('translates the messages it gives the default slot', async () => {
    signIn.mockResolvedValueOnce(mobileStep).mockResolvedValueOnce({
      ...mobileStep,
      data: {fieldErrors: [{identifier: 'mobile', message: 'validation.pattern.invalid'}]},
    });
    const slot = vi.fn(() => []);
    const {render, scope} = setUp({default: slot});
    await settle();

    render();
    await (slot.mock.lastCall as any)[0].onSubmit({action: 'action_continue', inputs: {mobile: '555 0100'}});
    render();
    expect((slot.mock.lastCall as any)[0].fieldErrors).toEqual({
      mobile: 'This value does not match the required format.',
    });

    scope.stop();
  });

  it('gives a field named like an Object property its own message', async () => {
    signIn.mockResolvedValueOnce(mobileStep).mockResolvedValueOnce({
      ...mobileStep,
      data: {fieldErrors: [{identifier: 'constructor', message: 'Rejected'}]},
    });
    const slot = vi.fn(() => []);
    const {render, scope} = setUp({default: slot});
    await settle();

    render();
    await (slot.mock.lastCall as any)[0].onSubmit({action: 'action_continue', inputs: {constructor: 'x'}});
    render();
    expect((slot.mock.lastCall as any)[0].fieldErrors['constructor']).toBe('Rejected');

    scope.stop();
  });

  it('passes the field errors to the default UI', async () => {
    signIn.mockResolvedValueOnce(mobileStep).mockResolvedValueOnce(refusedMobileStep);
    const {render, scope} = setUp({});
    await settle();

    expect((render().props as any).serverFieldErrors).toBeNull();

    await (render().props as any).onSubmit({action: 'action_continue', inputs: {mobile: '555 0100'}});

    expect((render().props as any).serverFieldErrors).toEqual(fieldErrors);

    scope.stop();
  });
});
