// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, it, expect, vi, type Mock} from 'vitest';
import {ApiFetcher} from '../../../models/api';
import {ManagedSession, ManagedSessionListResponse} from '../../../models/managed-session';
import getMeSessions from '../getMeSessions';
import revokeMeSession from '../revokeMeSession';
import revokeMeSessions from '../revokeMeSessions';

type FetcherMock = Mock<ApiFetcher>;
type Run = (fetcher: ApiFetcher) => Promise<unknown>;

const baseUrl = 'https://localhost:8090';

const createFetcher = (body: unknown = {}, status = 200): FetcherMock =>
  vi.fn<ApiFetcher>().mockResolvedValue({
    json: () => Promise.resolve(body),
    ok: status < 400,
    status,
    statusText: 'OK',
    text: () => Promise.resolve(JSON.stringify(body)),
  } as Response);

const sentRequest = (fetcher: FetcherMock): {method: string | undefined; url: string} => {
  const [url, init] = fetcher.mock.calls[0];

  return {method: init.method, url};
};

describe('self-service sessions API', () => {
  it.each<[string, Run, string, string]>([
    [
      'getMeSessions',
      (fetcher: ApiFetcher) => getMeSessions({baseUrl, fetcher}),
      'GET',
      `${baseUrl}/users/me/sessions`,
    ],
    [
      'getMeSessions with paging',
      (fetcher: ApiFetcher) => getMeSessions({baseUrl, fetcher, limit: 5, offset: 10}),
      'GET',
      `${baseUrl}/users/me/sessions?limit=5&offset=10`,
    ],
    [
      'revokeMeSession',
      (fetcher: ApiFetcher) => revokeMeSession({baseUrl, fetcher, sessionId: 'sess/1'}),
      'DELETE',
      `${baseUrl}/users/me/sessions/sess%2F1`,
    ],
    [
      'revokeMeSessions',
      (fetcher: ApiFetcher) => revokeMeSessions({baseUrl, fetcher}),
      'DELETE',
      `${baseUrl}/users/me/sessions`,
    ],
    [
      'revokeMeSessions keeping the current session',
      (fetcher: ApiFetcher) => revokeMeSessions({baseUrl, excludeCurrent: true, fetcher}),
      'DELETE',
      `${baseUrl}/users/me/sessions?excludeCurrent=true`,
    ],
    [
      'getMeSessions with a url override',
      (fetcher: ApiFetcher) => getMeSessions({baseUrl, fetcher, url: 'https://rs.example.com/users/me/sessions'}),
      'GET',
      'https://rs.example.com/users/me/sessions',
    ],
  ])('%s sends the expected request', async (_name: string, run: Run, method: string, url: string) => {
    const fetcher: FetcherMock = createFetcher();

    await run(fetcher);

    expect(sentRequest(fetcher)).toEqual({method, url});
  });

  const session: ManagedSession = {
    authenticatedAt: '2026-10-14T09:00:00Z',
    createdAt: '2026-10-14T09:00:00Z',
    id: 'sess-1',
    isCurrent: true,
    lastActiveAt: '2026-10-14T09:05:00Z',
    participants: [{appId: 'app-1', firstJoinedAt: '2026-10-14T09:00:00Z', lastActiveAt: '2026-10-14T09:05:00Z'}],
    subjectId: 'user-1',
    type: 'SSO',
  };

  it('returns the page of sessions', async () => {
    const page: ManagedSessionListResponse = {count: 1, sessions: [session], startIndex: 1, totalResults: 1};

    await expect(getMeSessions({baseUrl, fetcher: createFetcher(page)})).resolves.toEqual(page);
  });

  it.each<[string, Run]>([
    ['revokeMeSession', (fetcher: ApiFetcher) => revokeMeSession({baseUrl, fetcher, sessionId: 'sess-1'})],
    ['revokeMeSessions', (fetcher: ApiFetcher) => revokeMeSessions({baseUrl, excludeCurrent: true, fetcher})],
  ])('%s returns the sessions it revoked', async (_name: string, run: Run) => {
    const revoked = {
      sessions: [
        {...session, participants: [{...session.participants[0], credentials: 'revoked', notification: 'requested'}]},
      ],
    };

    await expect(run(createFetcher(revoked))).resolves.toEqual(revoked);
  });

  it.each<[string, Run]>([
    ['revokeMeSession', (fetcher: ApiFetcher) => revokeMeSession({baseUrl, fetcher, sessionId: 'sess-1'})],
    ['revokeMeSessions', (fetcher: ApiFetcher) => revokeMeSessions({baseUrl, fetcher})],
  ])('%s returns no sessions when the server revoked none', async (_name: string, run: Run) => {
    await expect(run(createFetcher(undefined, 204))).resolves.toEqual({sessions: []});
  });

  it('reports a delegated token as forbidden', async () => {
    const fetcher: FetcherMock = createFetcher({code: 'SSM-1007'}, 403);

    await expect(revokeMeSession({baseUrl, fetcher, sessionId: 'sess-1'})).rejects.toMatchObject({
      code: 'revokeMeSession-ForbiddenError-001',
      statusCode: 403,
    });
  });

  it('rejects keeping the current session when the access token identifies none', async () => {
    const fetcher: FetcherMock = createFetcher(
      {
        code: 'SSM-1006',
        message: {defaultValue: 'Current session unknown', key: 'error.sessionmgt.current_session_unknown'},
      },
      400,
    );

    await expect(revokeMeSessions({baseUrl, excludeCurrent: true, fetcher})).rejects.toMatchObject({
      code: 'revokeMeSessions-ResponseError-001',
      message: 'Failed to revoke your sessions: Current session unknown',
      statusCode: 400,
    });
  });

  it('rejects an empty session ID before any request', async () => {
    const fetcher: FetcherMock = createFetcher();

    await expect(revokeMeSession({baseUrl, fetcher, sessionId: ' '})).rejects.toMatchObject({
      code: 'revokeMeSession-ValidationError-002',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
