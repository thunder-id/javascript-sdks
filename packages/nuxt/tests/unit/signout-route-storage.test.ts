// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, sort-keys, @typescript-eslint/explicit-function-return-type */

import {beforeEach, describe, expect, it, vi} from 'vitest';

const mocks = vi.hoisted(() => ({
  deleteChunkedCookie: vi.fn(),
  deleteCookie: vi.fn(),
  endServerSession: vi.fn<(sessionId: string) => Promise<void>>(),
  signOut: vi.fn<(sessionId: string) => Promise<string>>(),
}));

vi.mock('h3', () => ({defineEventHandler: (handler: unknown) => handler, deleteCookie: mocks.deleteCookie}));
vi.mock('#imports', () => ({
  useRuntimeConfig: () => ({public: {thunderid: {afterSignOutUrl: '/'}}, thunderid: {sessionSecret: 'secret'}}),
}));
vi.mock('../../src/runtime/server/ThunderIDNuxtClient', () => ({
  default: {getInstance: () => ({signOut: mocks.signOut})},
}));
vi.mock('../../src/runtime/server/utils/checkBffRequest', () => ({refuseCrossSiteRequest: () => undefined}));
vi.mock('../../src/runtime/server/utils/chunkedCookie', () => ({deleteChunkedCookie: mocks.deleteChunkedCookie}));
vi.mock('../../src/runtime/server/utils/serverSession', () => ({
  verifyAndRehydrateSession: () => Promise.resolve({sessionId: 'session-1'}),
}));
vi.mock('../../src/runtime/server/utils/session', () => ({
  endServerSession: mocks.endServerSession,
  getSessionCookieName: () => 'session',
  getSessionCookieOptions: () => ({}),
  getTempSessionCookieName: () => 'temp',
  getTempSessionCookieOptions: () => ({}),
}));

// eslint-disable-next-line import-x/first
import signout from '../../src/runtime/server/routes/auth/session/signout.post';

type Handler = (event: unknown) => Promise<{error?: string; redirectUrl?: string}>;

describe('POST /api/auth/signout with storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signOut.mockResolvedValue('https://localhost:8090/oauth2/logout');
    mocks.endServerSession.mockResolvedValue();
  });

  it('removes the session from storage and clears the cookies', async () => {
    const result = await (signout as unknown as Handler)({});

    expect(mocks.endServerSession).toHaveBeenCalledWith('session-1');
    expect(mocks.deleteChunkedCookie).toHaveBeenCalled();
    expect(result).toEqual({redirectUrl: 'https://localhost:8090/oauth2/logout'});
  });

  it('keeps the cookies and reports failure when the session cannot be removed from storage', async () => {
    mocks.endServerSession.mockRejectedValue(new Error('storage down'));

    const result = await (signout as unknown as Handler)({});

    expect(result).toEqual({error: 'The session could not be ended. Try signing out again.'});
    expect(mocks.deleteChunkedCookie).not.toHaveBeenCalled();
    expect(mocks.deleteCookie).not.toHaveBeenCalled();
  });
});
