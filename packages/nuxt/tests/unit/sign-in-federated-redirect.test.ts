// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, @typescript-eslint/no-explicit-any, @typescript-eslint/explicit-function-return-type */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {effectScope, ref, type EffectScope} from 'vue';

const redirectURL = 'https://idp.example.com/authorize?state=server-state';

const signIn = vi.fn();
const initiateOAuthRedirect = vi.fn();
const useOAuthCallback = vi.fn();
const storageManager = {
  getTemporaryData: vi.fn(() => Promise.resolve({challengeToken: 'challenge-2'})),
  removeTemporaryDataParameter: vi.fn(() => Promise.resolve()),
  setSessionStateDataParameter: vi.fn(() => Promise.resolve()),
  setTemporaryDataParameter: vi.fn(() => Promise.resolve()),
};

vi.mock('@thunderid/browser', () => ({
  ConsentConstants: {},
  EmbeddedFlowType: {Authentication: 'AUTHENTICATION'},
  EmbeddedSignInFlowStatus: {Complete: 'COMPLETE', Error: 'ERROR'},
  EmbeddedSignInFlowType: {Redirection: 'REDIRECTION'},
  ThunderIDRuntimeError: class ThunderIDRuntimeError extends Error {},
}));

vi.mock('@thunderid/vue', () => ({
  BaseSignIn: {name: 'BaseSignIn'},
  extractErrorMessage: vi.fn(() => 'error'),
  handlePasskeyAuthentication: vi.fn(),
  handlePasskeyRegistration: vi.fn(),
  initiateOAuthRedirect: (...args: unknown[]) => initiateOAuthRedirect(...args),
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
  useI18n: () => ({t: (key: string) => key}),
  useOAuthCallback: (...args: unknown[]) => useOAuthCallback(...args),
}));

vi.mock('#imports', () => ({
  useThunderID: () => ({
    afterSignInUrl: '/',
    applicationId: 'app-1',
    getStorageManager: () => storageManager,
    isInitialized: ref(true),
    isLoading: ref(false),
    scopes: undefined,
    signIn,
    vendor: 'thunderid',
  }),
}));

const {default: SignIn} = await import('../../src/runtime/components/auth/SignIn');

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe('SignIn (Nuxt) federated redirect', () => {
  let scope: EffectScope;

  const setup = (): void => {
    scope = effectScope();
    scope.run(() =>
      (SignIn as any).setup({className: '', size: 'medium', variant: 'outlined'}, {
        attrs: {},
        emit: vi.fn(),
        slots: {},
      } as any),
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('__NUXT_CLIENT__', true);
    vi.stubGlobal('window', {location: {search: ''}});
    vi.stubGlobal('sessionStorage', {getItem: vi.fn(() => null), removeItem: vi.fn(), setItem: vi.fn()});
  });

  afterEach(() => {
    scope.stop();
    vi.unstubAllGlobals();
  });

  it('stores the challenge token before it redirects', async () => {
    signIn.mockResolvedValue({
      challengeToken: 'challenge-2',
      data: {redirectURL},
      executionId: 'exec-1',
      flowStatus: 'INCOMPLETE',
      type: 'REDIRECTION',
    });

    setup();
    await settle();

    expect(initiateOAuthRedirect).toHaveBeenCalledWith(redirectURL, 'thunderid');
    expect(storageManager.setTemporaryDataParameter).toHaveBeenCalledWith('challengeToken', 'challenge-2');
  });

  it('sends the stored challenge token with the callback code', async () => {
    vi.stubGlobal('window', {location: {search: '?code=code-1&state=server-state'}});
    signIn.mockResolvedValue({executionId: 'exec-1', flowStatus: 'INCOMPLETE'});

    setup();
    await useOAuthCallback.mock.calls[0][0].onSubmit({
      flowId: 'exec-1',
      inputs: {code: 'code-1', state: 'server-state'},
    });

    expect(signIn).toHaveBeenCalledWith(
      expect.objectContaining({challengeToken: 'challenge-2', executionId: 'exec-1'}),
    );
  });
});
