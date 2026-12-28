// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {flushPromises} from '@vue/test-utils';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {effectScope, ref, type EffectScope} from 'vue';
import {useOAuthCallback} from '../../composables/auth/useOAuthCallback';

describe('useOAuthCallback', () => {
  let scope: EffectScope;

  const run = async (path: string, onSubmit = vi.fn(), onError = vi.fn()): Promise<void> => {
    window.history.replaceState({}, '', path);
    scope = effectScope();
    scope.run(() => useOAuthCallback({currentFlowId: ref('flow-1'), isInitialized: ref(true), onError, onSubmit}));
    await flushPromises();
  };

  afterEach(() => {
    scope.stop();
    window.history.replaceState({}, '', '/');
  });

  it('submits the code, nonce and state the identity provider returned', async () => {
    const onSubmit = vi.fn().mockResolvedValue({flowStatus: 'INCOMPLETE'});

    await run('/signin?code=auth-code&state=flow-state&nonce=test-nonce', onSubmit);

    expect(onSubmit).toHaveBeenCalledWith({
      flowId: 'flow-1',
      inputs: {code: 'auth-code', nonce: 'test-nonce', state: 'flow-state'},
    });
  });

  it.each(['/signin?code=auth-code', '/signin?code=auth-code&state='])(
    'reports an error and submits nothing for a code without a state: %s',
    async (path: string) => {
      const onSubmit = vi.fn();
      const onError = vi.fn();

      await run(path, onSubmit, onError);

      expect(onError).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledWith(expect.objectContaining({message: expect.stringContaining('state')}));
      expect(onSubmit).not.toHaveBeenCalled();
      expect(window.location.search).toBe('');
    },
  );
});
