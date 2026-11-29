// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {MemoryCacheStore, SessionCookie} from '@thunderid/node';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {createSessionToken, endServerSession, verifySessionToken} from '../../src/runtime/server/utils/session';
import {setServerStorage} from '../../src/runtime/server/utils/serverStorage';

const SECRET = 'a-session-secret-that-is-at-least-32-bytes';

const createSession = (): Promise<string> =>
  createSessionToken(
    {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      scopes: 'openid',
      sessionId: 'session-1',
      sid: 'sid-1',
      userId: 'user-1',
    },
    SECRET,
  );

describe('session cookie with a storage', () => {
  let storage: MemoryCacheStore;

  beforeEach(() => {
    storage = new MemoryCacheStore();
    setServerStorage(storage, '0:app');
  });

  afterEach(() => {
    setServerStorage(undefined);
  });

  it('puts only a reference to the session in the cookie', async () => {
    const cookie: Record<string, unknown> = await SessionCookie.unseal(await createSession(), SECRET);

    expect(cookie).toMatchObject({sessionId: 'session-1', type: 'session-ref'});
    expect(cookie).not.toHaveProperty('accessToken');
    expect(await storage.getData('thunderid:0:app:session:session-1')).toContain('refresh-token');
  });

  it('reads the session back from storage', async () => {
    expect(await verifySessionToken(await createSession(), SECRET)).toMatchObject({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      sessionId: 'session-1',
      sid: 'sid-1',
      sub: 'user-1',
      type: 'session',
    });
  });

  it('refuses every copy of the cookie once the session has ended', async () => {
    const token: string = await createSession();

    await endServerSession('session-1');

    await expect(verifySessionToken(token, SECRET)).rejects.toThrow();
  });

  it('still reads a session cookie written before storage was configured', async () => {
    setServerStorage(undefined);
    const token: string = await createSession();

    setServerStorage(storage, '0:app');

    expect((await verifySessionToken(token, SECRET)).accessToken).toBe('access-token');
  });
});
