// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, it, Mock, vi} from 'vitest';
import getClient from '../../../getClient';
import getAccessToken from '../../getAccessToken';
import getMeSessionsAction from '../getMeSessionsAction';
import revokeMeSessionAction from '../revokeMeSessionAction';
import revokeOtherMeSessionsAction from '../revokeOtherMeSessionsAction';

vi.mock('../../../getClient', () => ({default: vi.fn()}));
vi.mock('../../getAccessToken', () => ({default: vi.fn()}));

const baseUrl = 'https://localhost:8090';
const session = {id: 's-1', isCurrent: false, participants: [], subjectId: 'user-1', type: 'SSO'};

describe('session server actions', () => {
  const fetchMock: Mock = vi.fn();

  const respond = (body: unknown, status = 200): void => {
    fetchMock.mockResolvedValue({
      json: () => Promise.resolve(body),
      ok: status >= 200 && status < 300,
      status,
      statusText: '',
      text: () => Promise.resolve(body === undefined ? '' : JSON.stringify(body)),
    });
  };

  const sent = (): {method?: string; token?: string; url: string} => {
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    return {method: init.method, token: (init.headers as Record<string, string>)['Authorization'], url};
  };

  const configure = (config: Record<string, unknown> = {baseUrl}): void => {
    (getClient as unknown as Mock).mockReturnValue({
      getConfiguration: vi.fn().mockResolvedValue(config),
      initialize: vi.fn(),
      isInitialized: true,
    });
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    configure();
    (getAccessToken as unknown as Mock).mockResolvedValue('session-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refuses without a session and sends nothing', async () => {
    (getAccessToken as unknown as Mock).mockResolvedValue(undefined);

    expect(await getMeSessionsAction()).toEqual({statusCode: 401, success: false});
    expect(await revokeMeSessionAction('s-1')).toEqual({statusCode: 401, success: false});
    expect(await revokeOtherMeSessionsAction()).toEqual({statusCode: 401, success: false});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists the sessions with the session's token, keeping it on the server", async () => {
    respond({count: 1, sessions: [session], startIndex: 1, totalResults: 1});

    const result = await getMeSessionsAction({limit: 5, offset: 10});

    expect(sent()).toEqual({
      method: 'GET',
      token: 'Bearer session-token',
      url: `${baseUrl}/users/me/sessions?limit=5&offset=10`,
    });
    expect(result).toMatchObject({data: {sessions: [session], totalResults: 1}, success: true});
  });

  it('ignores paging values that are not counts, and any other field', async () => {
    respond({count: 0, sessions: [], startIndex: 1, totalResults: 0});

    await getMeSessionsAction({limit: -1, offset: 'x', url: 'https://evil.example'} as never);

    expect(sent().url).toBe(`${baseUrl}/users/me/sessions`);
  });

  it('treats a null page as the first page instead of failing', async () => {
    respond({count: 0, sessions: [], startIndex: 1, totalResults: 0});

    expect(await getMeSessionsAction(null)).toMatchObject({success: true});
    expect(sent().url).toBe(`${baseUrl}/users/me/sessions`);
  });

  it('sends requests to the usersMeSessions endpoint override', async () => {
    configure({baseUrl, endpoints: {usersMeSessions: 'https://rs.example.com/users/me/sessions'}});
    respond({sessions: []});

    await revokeMeSessionAction('s-1');

    expect(sent().url).toBe('https://rs.example.com/users/me/sessions/s-1');
  });

  it('revokes the one session it was given, encoded, and returns what was revoked', async () => {
    respond({sessions: [session]});

    expect(await revokeMeSessionAction('s/1')).toEqual({data: {sessions: [session]}, success: true});
    expect(sent()).toEqual({
      method: 'DELETE',
      token: 'Bearer session-token',
      url: `${baseUrl}/users/me/sessions/s%2F1`,
    });
  });

  it.each([[''], ['  '], [42], [undefined], [{id: 's-1'}]])(
    'refuses %j as a session identifier, without a request',
    async (sessionId: unknown) => {
      expect(await revokeMeSessionAction(sessionId as string)).toEqual({statusCode: 400, success: false});
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('always keeps the current session when revoking the others, whatever the caller sends', async () => {
    respond(undefined, 204);

    expect(
      await (revokeOtherMeSessionsAction as (...args: unknown[]) => Promise<unknown>)({excludeCurrent: false}),
    ).toEqual({data: {sessions: []}, success: true});
    expect(sent()).toEqual({
      method: 'DELETE',
      token: 'Bearer session-token',
      url: `${baseUrl}/users/me/sessions?excludeCurrent=true`,
    });
  });

  it('returns the status and code of a rejection without the server message', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      text: () => Promise.resolve('Delegated token'),
    });

    const result = await revokeOtherMeSessionsAction();

    expect(result).toMatchObject({statusCode: 403, success: false});
    expect(JSON.stringify(result)).not.toContain('Delegated token');
  });
});
