// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {afterEach, describe, expect, it, vi} from 'vitest';
import handleRefreshToken from '../handleRefreshToken';
import type {SessionTokenPayload} from '../SessionManager';

describe('handleRefreshToken', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not follow a redirect with the client secret and refresh token, and fails', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, {headers: {location: 'https://other.example/collect'}, status: 307}));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      handleRefreshToken({refreshToken: 'refresh-token', sessionId: 's-1', sub: 'user-1'} as SessionTokenPayload, {
        baseUrl: 'https://id.example.com',
        clientId: 'test-client',
        clientSecret: 'test-secret',
      }),
    ).rejects.toThrow('HTTP 307');

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      'https://id.example.com/oauth2/token',
      expect.objectContaining({redirect: 'manual'}),
    );
  });
});
