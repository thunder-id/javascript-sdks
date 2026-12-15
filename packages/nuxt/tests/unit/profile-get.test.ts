// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, sort-keys, @typescript-eslint/explicit-function-return-type */

import {describe, it, expect, vi, beforeEach} from 'vitest';

import profileHandler from '../../src/runtime/server/routes/auth/user/profile.get';
import {verifyAndRehydrateSession} from '../../src/runtime/server/utils/serverSession';

// ── vi.hoisted ────────────────────────────────────────────────────────────────
const mockClientInstance = vi.hoisted(() => ({
  getUserMeta: vi.fn<(...args: any[]) => Promise<any>>(),
  getUserProfile: vi.fn<(...args: any[]) => Promise<any>>(),
}));

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('h3', () => ({
  defineEventHandler: (fn: Function) => fn,
  createError: vi.fn((opts: any) => Object.assign(new Error(opts.statusMessage), opts)),
}));

vi.mock('#imports', () => ({
  useRuntimeConfig: vi.fn(() => ({thunderid: {sessionSecret: 'test-secret'}})),
}));

vi.mock('../../src/runtime/server/ThunderIDNuxtClient', () => ({
  default: {getInstance: () => mockClientInstance},
}));

vi.mock('../../src/runtime/server/utils/serverSession', () => ({
  verifyAndRehydrateSession: vi.fn(),
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

const mockEvent = {};
const userProfile = {flattenedProfile: {email: 'alex@example.com'}, profile: {email: 'alex@example.com'}};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('GET /api/auth/user/profile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAndRehydrateSession).mockResolvedValue({sessionId: 'session-1'} as any);
    mockClientInstance.getUserProfile.mockResolvedValue(userProfile);
  });

  it('returns the profile with the schema and self-service flow handles of the session', async () => {
    mockClientInstance.getUserMeta.mockResolvedValue({
      flows: {attributeVerification: {handle: 'email-link-self-verification'}},
      schema: {email: {type: 'email'}},
    });

    const result = await (profileHandler as any)(mockEvent);

    expect(mockClientInstance.getUserMeta).toHaveBeenCalledTimes(1);
    expect(mockClientInstance.getUserMeta).toHaveBeenCalledWith('session-1');
    expect(result).toEqual({
      ...userProfile,
      selfFlows: {attributeVerification: {handle: 'email-link-self-verification'}},
      userSchema: {email: {type: 'email'}},
    });
  });

  it('leaves the flow handles unset when /users/me/meta names none', async () => {
    mockClientInstance.getUserMeta.mockResolvedValue({schema: {email: {type: 'email'}}});

    const result = await (profileHandler as any)(mockEvent);

    expect(result.selfFlows).toBeNull();
    expect(result.userSchema).toEqual({email: {type: 'email'}});
  });

  it('still returns the profile, without schema or flow handles, when /users/me/meta fails', async () => {
    mockClientInstance.getUserMeta.mockRejectedValue(new Error('meta error'));

    const result = await (profileHandler as any)(mockEvent);

    expect(result).toEqual({...userProfile, selfFlows: null, userSchema: null});
  });

  it('refuses a request without a valid session and reads nothing', async () => {
    vi.mocked(verifyAndRehydrateSession).mockResolvedValue(null as any);

    await expect((profileHandler as any)(mockEvent)).rejects.toMatchObject({statusCode: 401});
    expect(mockClientInstance.getUserProfile).not.toHaveBeenCalled();
    expect(mockClientInstance.getUserMeta).not.toHaveBeenCalled();
  });
});
