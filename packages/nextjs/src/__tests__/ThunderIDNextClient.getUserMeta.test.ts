// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, it, Mock, vi} from 'vitest';
import ThunderIDNextClient from '../ThunderIDNextClient';

vi.mock('../server/actions/getSessionId', () => ({default: vi.fn()}));

describe('ThunderIDNextClient.getUserMeta', () => {
  let client: ThunderIDNextClient;
  const fetchMock: Mock = vi.fn();
  let getAccessToken: Mock;

  const respond = (body: unknown, status = 200): void => {
    fetchMock.mockResolvedValue({
      json: () => Promise.resolve(body),
      ok: status >= 200 && status < 300,
      status,
      statusText: '',
      text: () => Promise.resolve(JSON.stringify(body)),
    });
  };

  beforeEach(() => {
    client = new ThunderIDNextClient();
    client.isInitialized = true;
    vi.spyOn(client, 'getStorageManager').mockReturnValue({
      getConfigData: vi.fn().mockResolvedValue({baseUrl: 'https://localhost:8090'}),
    } as never);
    getAccessToken = vi.spyOn(client, 'getAccessToken').mockResolvedValue('access-token') as Mock;
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('reads the schema and the self-service flow handles with the session token', async () => {
    respond({
      flows: {attributeVerification: {handle: 'email-link-self-verification'}},
      schema: {email: {type: 'email'}},
    });

    const meta = await client.getUserMeta('session-1');

    expect(meta).toEqual({
      flows: {attributeVerification: {handle: 'email-link-self-verification'}},
      schema: {email: {type: 'email'}},
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://localhost:8090/users/me/meta');
    expect((init.headers as Record<string, string>)['Authorization']).toBe('Bearer access-token');
    expect(getAccessToken).toHaveBeenCalledWith('session-1');
  });

  it('returns null when the read fails, and getUserSchema then returns null', async () => {
    respond({message: 'down'}, 500);

    expect(await client.getUserMeta('session-1')).toBeNull();
    expect(await client.getUserSchema('session-1')).toBeNull();
  });

  it('keeps getUserSchema returning the schema alone', async () => {
    respond({
      flows: {attributeVerification: {handle: 'email-link-self-verification'}},
      schema: {email: {type: 'email'}},
    });

    expect(await client.getUserSchema('session-1')).toEqual({email: {type: 'email'}});
  });
});
