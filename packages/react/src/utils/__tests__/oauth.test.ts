// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {navigate} from '@thunderid/browser';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {initiateOAuthRedirect} from '../oauth';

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

  it('keeps the state the URL already has and stores the return path under it', () => {
    const redirectURL = 'https://idp.example.com/authorize?client_id=c-1&state=server-state';

    initiateOAuthRedirect(redirectURL, 'thunderid');

    expect(navigate).toHaveBeenCalledWith(redirectURL);
    expect(sessionStorage.length).toBe(1);
    expect(JSON.parse(sessionStorage.getItem('thunderid_oauth_server-state') ?? '{}')).toEqual(
      expect.objectContaining({path: window.location.pathname}),
    );
  });

  it.each([
    'https://idp.example.com/authorize?client_id=c-1',
    'https://idp.example.com/authorize?client_id=c-1&state=',
  ])('adds a fresh state to a URL that has none: %s', (redirectURL: string) => {
    initiateOAuthRedirect(redirectURL, 'thunderid');

    const target: URL = new URL(vi.mocked(navigate).mock.calls[0][0]);
    expect(target.origin + target.pathname).toBe('https://idp.example.com/authorize');
    expect(target.searchParams.get('state')).toBeTruthy();
    expect(sessionStorage.getItem(`thunderid_oauth_${target.searchParams.get('state')}`)).not.toBeNull();
    expect(sessionStorage.length).toBe(1);
  });

  it('stores the return path it is given', () => {
    initiateOAuthRedirect('https://idp.example.com/authorize?state=server-state', 'thunderid', '/signup');

    expect(JSON.parse(sessionStorage.getItem('thunderid_oauth_server-state') ?? '{}').path).toBe('/signup');
  });

  it('refuses a URL that is not http or https, without navigating', () => {
    expect(() => initiateOAuthRedirect('javascript:alert(1)//', 'thunderid')).toThrow(
      expect.objectContaining({code: 'oauth-redirect-url-invalid-scheme'}),
    );
    expect(navigate).not.toHaveBeenCalled();
    expect(sessionStorage.length).toBe(0);
  });
});
