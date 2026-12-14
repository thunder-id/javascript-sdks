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

  it('submits no state when the URL carries none', async () => {
    window.history.replaceState({}, '', '/signin?code=auth-code');
    const onSubmit = vi.fn().mockResolvedValue({flowStatus: 'INCOMPLETE'});

    renderHook(() => useOAuthCallback({currentExecutionId: 'exec-1', isInitialized: true, onSubmit}));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({executionId: 'exec-1', inputs: {code: 'auth-code'}});
  });
});
