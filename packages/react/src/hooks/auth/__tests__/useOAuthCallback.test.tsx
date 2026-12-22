// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {renderHook, waitFor} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {useOAuthCallback} from '../useOAuthCallback';

describe('useOAuthCallback', () => {
  afterEach(() => {
    window.history.replaceState({}, '', '/');
    sessionStorage.clear();
  });

  it('submits the code, nonce and state the identity provider returned', async () => {
    window.history.replaceState({}, '', '/signin?code=auth-code&state=flow-state&nonce=test-nonce');
    const onSubmit = vi.fn().mockResolvedValue({flowStatus: 'INCOMPLETE'});

    renderHook(() => useOAuthCallback({currentExecutionId: 'exec-1', isInitialized: true, onSubmit}));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({
      executionId: 'exec-1',
      inputs: {code: 'auth-code', nonce: 'test-nonce', state: 'flow-state'},
    });
  });

  it.each(['/signin?code=auth-code', '/signin?code=auth-code&state='])(
    'reports an error and submits nothing for a code without a state: %s',
    async (path: string) => {
      window.history.replaceState({}, '', path);
      const onSubmit = vi.fn();
      const onError = vi.fn();

      renderHook(() => useOAuthCallback({currentExecutionId: 'exec-1', isInitialized: true, onError, onSubmit}));

      await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
      expect(onError).toHaveBeenCalledWith(expect.objectContaining({message: expect.stringContaining('state')}));
      expect(onSubmit).not.toHaveBeenCalled();
      expect(window.location.search).toBe('');
    },
  );
});
