// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, @typescript-eslint/no-explicit-any, @typescript-eslint/explicit-function-return-type */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {effectScope, ref, type EffectScope} from 'vue';

const redirectURL = 'https://idp.example.com/authorize?state=server-state';

const signIn = vi.fn();
const initiateOAuthRedirect = vi.fn();
const useOAuthCallback = vi.fn();
const runtimeConfig = {public: {thunderid: {applicationId: 'app-1', baseUrl: 'https://localhost:8090', scopes: []}}};

// What the module's own plugin provides to `useThunderID`, set again for each page load.
let provided: any;

vi.mock('#app', () => ({
  defineNuxtPlugin: (plugin: unknown) => plugin,
  navigateTo: vi.fn(),
  refreshNuxtData: vi.fn(),
  useRequestEvent: () => undefined,
  useRuntimeConfig: () => runtimeConfig,
  useState: (_key: string, init: () => unknown) => ref(init()),
}));

vi.mock('../../src/runtime/components/ThunderIDRoot', () => ({default: {name: 'ThunderIDRoot'}}));

vi.mock('@thunderid/vue', () => ({
  THUNDERID_KEY: 'thunderid',
  ThunderIDPlugin: {},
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
  useCurrentProjectState: () => ({currentProject: ref(null), restore: vi.fn(), setCurrentProject: vi.fn()}),
  useOAuthCallback: (...args: unknown[]) => useOAuthCallback(...args),
}));

vi.mock('#imports', () => ({
  useThunderID: () => ({...provided, signIn}),
}));

const {default: SignIn} = await import('../../src/runtime/components/auth/SignIn');
const {default: thunderIDPlugin} = await import('../../src/runtime/plugins/thunderid');

// What the browser keeps across page loads.
const stored = new Map<string, string>();

const createStorage = () => {
  const items = stored;

  return {
    getItem: (key: string) => items.get(key) ?? null,
    removeItem: (key: string) => void items.delete(key),
    setItem: (key: string, value: string) => void items.set(key, value),
  };
};

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe('SignIn (Nuxt) federated redirect', () => {
  let scope: EffectScope;
  let renderPage: () => any;

  const loadPage = (search = ''): void => {
    scope?.stop();
    useOAuthCallback.mockClear();
    vi.stubGlobal('window', {location: {search}});
    (thunderIDPlugin as any)({
      hook: vi.fn(),
      vueApp: {
        component: vi.fn(),
        provide: (_key: unknown, value: unknown) => {
          provided = value;
        },
        use: vi.fn(),
      },
    });
    scope = effectScope();
    renderPage = scope.run(() =>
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
    stored.clear();
    vi.stubGlobal('sessionStorage', createStorage());
    vi.stubGlobal('localStorage', createStorage());
  });

  afterEach(() => {
    scope.stop();
    vi.unstubAllGlobals();
  });

  const redirectStep = {
    challengeToken: 'challenge-2',
    data: {redirectURL},
    executionId: 'exec-1',
    flowStatus: 'INCOMPLETE',
    type: 'REDIRECTION',
  };

  /** Submits the step on screen, as its form does. */
  const submit = (payload: unknown): Promise<void> => renderPage().props.onSubmit(payload);

  const submitCallback = (): Promise<void> =>
    useOAuthCallback.mock.calls[0][0].onSubmit({
      flowId: 'exec-1',
      inputs: {code: 'code-1', state: 'server-state'},
    });

  it('sends the challenge token of the redirect step with the callback code', async () => {
    signIn.mockResolvedValueOnce(redirectStep);
    loadPage();
    await settle();
    expect(initiateOAuthRedirect.mock.calls[0][0]).toBe(redirectURL);

    signIn.mockResolvedValueOnce({executionId: 'exec-1', flowStatus: 'INCOMPLETE'});
    loadPage('?code=code-1&state=server-state');
    await submitCallback();

    expect(signIn).toHaveBeenLastCalledWith(
      expect.objectContaining({challengeToken: 'challenge-2', executionId: 'exec-1'}),
    );
  });

  it('sends the challenge token of a redirect that follows a submitted step', async () => {
    signIn.mockResolvedValueOnce({
      challengeToken: 'challenge-1',
      executionId: 'exec-1',
      flowStatus: 'INCOMPLETE',
      type: 'VIEW',
    });
    loadPage();
    await settle();

    signIn.mockResolvedValueOnce(redirectStep);
    await submit({action: 'idp', inputs: {}});
    expect(signIn).toHaveBeenLastCalledWith(expect.objectContaining({challengeToken: 'challenge-1'}));
    expect(initiateOAuthRedirect.mock.calls[0][0]).toBe(redirectURL);

    signIn.mockResolvedValueOnce({executionId: 'exec-1', flowStatus: 'INCOMPLETE'});
    loadPage('?code=code-1&state=server-state');
    await submitCallback();

    expect(signIn).toHaveBeenLastCalledWith(expect.objectContaining({challengeToken: 'challenge-2'}));
  });

  it('leaves no authId behind', async () => {
    signIn.mockResolvedValueOnce(redirectStep);
    loadPage('?authId=auth-1');
    await settle();
    expect(initiateOAuthRedirect).toHaveBeenCalled();

    expect(JSON.stringify([...stored.entries()])).not.toContain('auth-1');
  });

  it('drops the stored challenge token once the flow completes', async () => {
    signIn.mockResolvedValueOnce(redirectStep);
    loadPage();
    await settle();
    expect(await provided.getStorageManager().getFlowChallengeToken('exec-1')).toBe('challenge-2');

    signIn.mockResolvedValueOnce({flowStatus: 'COMPLETE'});
    loadPage('?code=code-1&state=server-state');
    await submitCallback();

    expect(await provided.getStorageManager().getFlowChallengeToken('exec-1')).toBeUndefined();
  });

  it('drops the stored challenge token when the provider returns an error', async () => {
    signIn.mockResolvedValueOnce(redirectStep);
    loadPage();
    await settle();

    loadPage('?error=access_denied');
    useOAuthCallback.mock.calls[0][0].onError(new Error('access_denied'));
    await settle();

    expect(await provided.getStorageManager().getFlowChallengeToken('exec-1')).toBeUndefined();
  });

  it('provides no storage while rendering on the server', () => {
    vi.stubGlobal('__NUXT_CLIENT__', false);
    loadPage();

    expect(provided.getStorageManager()).toBeUndefined();
  });
});
