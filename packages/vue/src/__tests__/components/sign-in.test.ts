// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {flushPromises, mount} from '@vue/test-utils';
import {afterEach, beforeEach, describe, expect, it, vi, type Mock} from 'vitest';
import {ref, type Ref} from 'vue';
import SignIn, {type SignInRenderProps} from '../../components/auth/sign-in/SignIn';
import {FLOW_META_KEY, I18N_KEY, THUNDERID_KEY} from '../../keys';

const mockNavigate: Mock = vi.fn();

vi.mock('@thunderid/browser', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  navigate: (...args: unknown[]): unknown => mockNavigate(...args),
}));

describe('SignIn federated redirect', () => {
  const redirectURL = 'https://idp.example.com/authorize?state=server-state';
  const redirectStep: Record<string, unknown> = {
    challengeToken: 'challenge-2',
    data: {redirectURL},
    executionId: 'exec-1',
    flowStatus: 'INCOMPLETE',
    type: 'REDIRECTION',
  };
  const setTemporaryDataParameter: Mock = vi.fn(() => Promise.resolve());
  const storageManager: Record<string, Mock> = {
    getTemporaryData: vi.fn(() => Promise.resolve({challengeToken: 'challenge-2'})),
    removeHybridDataParameter: vi.fn(() => Promise.resolve()),
    removeTemporaryDataParameter: vi.fn(() => Promise.resolve()),
    setHybridDataParameter: vi.fn(() => Promise.resolve()),
    setTemporaryDataParameter,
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
    expect(setTemporaryDataParameter).toHaveBeenCalledWith('challengeToken', 'challenge-2');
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
    expect(setTemporaryDataParameter).toHaveBeenLastCalledWith('challengeToken', 'challenge-2');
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
  });
});
