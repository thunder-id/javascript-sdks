// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {NextRequest} from 'next/server';
import {beforeEach, describe, expect, it, Mock, vi} from 'vitest';
import SessionManager from '../../../utils/SessionManager';
import thunderIDProxy, {isOAuthCallbackPath} from '../thunderIDProxy';

vi.mock('../../../utils/sessionUtils', () => ({
  getSessionFromRequest: vi.fn(() => Promise.resolve(undefined)),
  getSessionIdFromRequest: vi.fn(() => Promise.resolve(undefined)),
}));

vi.mock('../../../utils/SessionManager', () => ({
  default: {
    getSessionCookieName: vi.fn(() => 'session'),
    getSessionCookieOptions: vi.fn(() => ({})),
    getTempSessionCookieName: vi.fn(() => 'temp'),
    verifySessionTokenForRefresh: vi.fn(),
    verifyTempSession: vi.fn(),
  },
}));

describe('isOAuthCallbackPath', () => {
  it('matches the path of an absolute afterSignInUrl, ignoring a trailing slash', () => {
    expect(isOAuthCallbackPath(new URL('https://app.example/dashboard/?code=a'), 'https://app.example/dashboard')).toBe(
      true,
    );
  });

  it('matches the path of a relative afterSignInUrl', () => {
    expect(isOAuthCallbackPath(new URL('https://app.example/dashboard'), '/dashboard')).toBe(true);
  });

  it('matches the root when afterSignInUrl is unset, as the client then derives it from the origin', () => {
    expect(isOAuthCallbackPath(new URL('https://app.example/'), undefined)).toBe(true);
    expect(isOAuthCallbackPath(new URL('https://app.example/admin'), undefined)).toBe(false);
  });

  it('does not match any other path', () => {
    expect(isOAuthCallbackPath(new URL('https://app.example/admin'), '/dashboard')).toBe(false);
    expect(isOAuthCallbackPath(new URL('https://app.example/dashboard/settings'), '/dashboard')).toBe(false);
  });
});

describe('thunderIDProxy protectRoute during an OAuth callback', () => {
  const protect = thunderIDProxy(async (thunderid) => thunderid.protectRoute(), {
    afterSignInUrl: 'https://app.example/dashboard',
    signInUrl: '/sign-in',
  });

  const requestTo = (path: string): NextRequest =>
    new NextRequest(new URL(path, 'https://app.example'), {headers: {cookie: 'temp=temp-token'}});

  beforeEach(() => {
    (SessionManager.verifyTempSession as unknown as Mock).mockResolvedValue({sessionId: 's-1'});
  });

  it('lets the callback through on the afterSignInUrl path, before the code is redeemed', async () => {
    const response = await protect(requestTo('/dashboard?code=a&state=b'));

    expect(response.headers.get('location')).toBeNull();
  });

  it('redirects a signed-out request on another protected path that has code and state parameters', async () => {
    const response = await protect(requestTo('/admin?code=a&state=b'));

    expect(response.headers.get('location')).toBe('https://app.example/sign-in');
  });
});
