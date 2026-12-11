// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {navigate} from '@thunderid/browser';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {initiateOAuthRedirect} from '../../utils/oauth';

vi.mock('@thunderid/browser', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  navigate: vi.fn(),
}));

describe('initiateOAuthRedirect', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.mocked(navigate).mockClear();
    sessionStorage.clear();
  });

  it('redirects to an https URL with a fresh state', () => {
    initiateOAuthRedirect('https://idp.example.com/authorize?client_id=c-1', 'thunderid');

    const target: URL = new URL(vi.mocked(navigate).mock.calls[0][0]);
    expect(target.origin + target.pathname).toBe('https://idp.example.com/authorize');
    expect(target.searchParams.get('state')).toBeTruthy();
    expect(sessionStorage.length).toBe(1);
  });

  it('refuses a URL that is not http or https, without navigating', () => {
    expect(() => initiateOAuthRedirect('javascript:alert(1)//', 'thunderid')).toThrow(
      expect.objectContaining({code: 'oauth-redirect-url-invalid-scheme'}),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });
});
