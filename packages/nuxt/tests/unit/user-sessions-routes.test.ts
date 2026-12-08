// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, sort-keys, @typescript-eslint/explicit-function-return-type */

import {getQuery, getRouterParam} from 'h3';
import {describe, it, expect, vi, beforeEach} from 'vitest';

import sessionDelete from '../../src/runtime/server/routes/auth/user/sessions/session.delete';
import sessionsDelete from '../../src/runtime/server/routes/auth/user/sessions/sessions.delete';
import sessionsGet from '../../src/runtime/server/routes/auth/user/sessions/sessions.get';
import {verifyAndRehydrateSession} from '../../src/runtime/server/utils/serverSession';

const mockClientInstance = vi.hoisted(() => ({
  getMeRequestConfig: vi.fn<(...args: any[]) => Promise<any>>(),
}));

const core = vi.hoisted(() => ({
  getMeSessions: vi.fn<(...args: any[]) => Promise<any>>(),
  revokeMeSession: vi.fn<(...args: any[]) => Promise<any>>(),
  revokeMeSessions: vi.fn<(...args: any[]) => Promise<any>>(),
}));

vi.mock('@thunderid/node', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  ...core,
}));

vi.mock('h3', () => ({
  defineEventHandler: (fn: Function) => fn,
  getQuery: vi.fn(),
  getRouterParam: vi.fn(),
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

const requestConfig = {
  baseUrl: 'https://localhost:8090',
  headers: {Authorization: 'Bearer session-token'},
  url: undefined,
};

describe('/api/auth/user/sessions routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAndRehydrateSession).mockResolvedValue({sessionId: 'session-1'} as any);
    vi.mocked(getQuery).mockReturnValue({});
    vi.mocked(getRouterParam).mockReturnValue('s-1');
    mockClientInstance.getMeRequestConfig.mockResolvedValue(requestConfig);
  });

  it.each([
    ['GET', sessionsGet],
    ['DELETE one', sessionDelete],
    ['DELETE the others', sessionsDelete],
  ])('%s rejects a missing session with 401 and sends nothing', async (_name: string, handler: unknown) => {
    vi.mocked(verifyAndRehydrateSession).mockResolvedValue(null as any);

    await expect((handler as any)({})).rejects.toMatchObject({statusCode: 401});
    expect(mockClientInstance.getMeRequestConfig).not.toHaveBeenCalled();
  });

  it("lists the sessions with the server-held session's token and the paging, and nothing else", async () => {
    vi.mocked(getQuery).mockReturnValue({limit: '5', offset: '10', url: 'https://evil.example'});
    core.getMeSessions.mockResolvedValue({sessions: [], totalResults: 0});

    await expect((sessionsGet as any)({})).resolves.toEqual({sessions: [], totalResults: 0});
    expect(mockClientInstance.getMeRequestConfig).toHaveBeenCalledWith('session-1', 'usersMeSessions');
    expect(core.getMeSessions).toHaveBeenCalledWith({...requestConfig, limit: 5, offset: 10});
  });

  it('refuses a malformed page', async () => {
    vi.mocked(getQuery).mockReturnValue({offset: 'x'});

    await expect((sessionsGet as any)({})).rejects.toMatchObject({statusCode: 400});
    expect(core.getMeSessions).not.toHaveBeenCalled();
  });

  it('revokes the one session in the route and returns what was revoked', async () => {
    core.revokeMeSession.mockResolvedValue({sessions: [{id: 's-1'}]});

    await expect((sessionDelete as any)({})).resolves.toEqual({sessions: [{id: 's-1'}]});
    expect(getRouterParam).toHaveBeenCalledWith({}, 'id', {decode: true});
    expect(core.revokeMeSession).toHaveBeenCalledWith({...requestConfig, sessionId: 's-1'});
  });

  it('refuses a route without a session identifier', async () => {
    vi.mocked(getRouterParam).mockReturnValue('  ');

    await expect((sessionDelete as any)({})).rejects.toMatchObject({statusCode: 400});
    expect(mockClientInstance.getMeRequestConfig).not.toHaveBeenCalled();
  });

  it('always keeps the current session when revoking the others, whatever the query says', async () => {
    vi.mocked(getQuery).mockReturnValue({excludeCurrent: 'false'});
    core.revokeMeSessions.mockResolvedValue({sessions: []});

    await expect((sessionsDelete as any)({})).resolves.toEqual({sessions: []});
    expect(core.revokeMeSessions).toHaveBeenCalledWith({...requestConfig, excludeCurrent: true});
  });

  it('keeps the server status and code without repeating its reply', async () => {
    core.revokeMeSessions.mockRejectedValue(
      Object.assign(new Error('secret upstream detail'), {code: 'SSM-1007', statusCode: 403}),
    );

    await expect((sessionsDelete as any)({})).rejects.toMatchObject({
      data: {code: 'SSM-1007'},
      statusCode: 403,
      statusMessage: 'The request failed.',
    });
  });
});
