// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, it, Mock, vi} from 'vitest';
import ThunderIDNextClient from '../../../../ThunderIDNextClient';
import SessionManager from '../../../../utils/SessionManager';
import getClient from '../../../getClient';
import getUserSchemaAction from '../getUserSchemaAction';

/** A cookie jar standing in for `cookies()` from `next/headers`. */
let jar: Map<string, string>;

vi.mock('next/headers', () => ({
  cookies: vi.fn(() => Promise.resolve({get: (name: string) => (jar.has(name) ? {value: jar.get(name)} : undefined)})),
}));
vi.mock('../../../getClient', () => ({default: vi.fn()}));

describe('getUserSchemaAction', () => {
  const getUserMeta: Mock = vi.fn();

  beforeEach(() => {
    getUserMeta.mockReset();
    (getClient as unknown as Mock).mockReturnValue({getUserMeta});
  });

  it('returns the schema and the self-service flow handles from one /users/me/meta read', async () => {
    getUserMeta.mockResolvedValue({
      flows: {attributeVerification: {handle: 'email-link-self-verification'}},
      schema: {email: {type: 'email'}},
    });

    const result = await getUserSchemaAction('session-1');

    expect(getUserMeta).toHaveBeenCalledTimes(1);
    expect(getUserMeta).toHaveBeenCalledWith('session-1');
    expect(result).toEqual({
      data: {
        selfFlows: {attributeVerification: {handle: 'email-link-self-verification'}},
        userSchema: {email: {type: 'email'}},
      },
      error: null,
      success: true,
    });
  });

  it('leaves the flow handles unset when /users/me/meta names none', async () => {
    getUserMeta.mockResolvedValue({schema: {email: {type: 'email'}}});

    const result = await getUserSchemaAction('session-1');

    expect(result.data).toEqual({selfFlows: null, userSchema: {email: {type: 'email'}}});
  });

  it('leaves both unset when /users/me/meta cannot be read', async () => {
    getUserMeta.mockResolvedValue(null);

    const result = await getUserSchemaAction('session-1');

    expect(result).toEqual({data: {selfFlows: null, userSchema: null}, error: null, success: true});
  });

  it('reports a failure without schema or flow handles', async () => {
    getUserMeta.mockRejectedValue(new Error('not initialized'));

    const result = await getUserSchemaAction('session-1');

    expect(result).toEqual({
      data: {selfFlows: null, userSchema: null},
      error: 'Failed to get user schema',
      success: false,
    });
  });
});

describe('getUserSchemaAction with the session cookie', () => {
  const fetchMock: Mock = vi.fn();

  const signIn = async (accessToken: string): Promise<void> => {
    jar.set(
      SessionManager.getSessionCookieName(),
      await SessionManager.createSessionToken(accessToken, 'user-1', 'session-1', 'openid', 3600, 'rt'),
    );
  };

  beforeEach(() => {
    vi.stubEnv('THUNDERID_SESSION_SECRET', 'a-session-secret-that-is-at-least-32-bytes');
    jar = new Map<string, string>();
    const client: ThunderIDNextClient = new ThunderIDNextClient();
    client.isInitialized = true;
    vi.spyOn(client, 'getStorageManager').mockReturnValue({
      getConfigData: vi.fn().mockResolvedValue({baseUrl: 'https://localhost:8090'}),
    } as never);
    (getClient as unknown as Mock).mockReturnValue(client);
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      json: () => Promise.resolve({flows: {attributeVerification: {handle: 'email-link-self-verification'}}}),
      ok: true,
      status: 200,
      statusText: '',
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reads with the cookie session's token, whatever session the caller names", async () => {
    await signIn('cookie-access-token');

    const result = await getUserSchemaAction('another-session');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://localhost:8090/users/me/meta');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer cookie-access-token');
    expect(result.data.selfFlows).toEqual({attributeVerification: {handle: 'email-link-self-verification'}});
  });

  it('reads nothing without a session cookie, whatever session the caller names', async () => {
    const result = await getUserSchemaAction('another-session');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.data).toEqual({selfFlows: null, userSchema: null});
  });

  it('reads nothing with a session cookie it cannot open', async () => {
    jar.set(SessionManager.getSessionCookieName(), 'not-a-sealed-session');

    const result = await getUserSchemaAction('session-1');

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.data).toEqual({selfFlows: null, userSchema: null});
  });
});
