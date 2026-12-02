// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {MemoryCacheStore, SessionCookie, toLogoutRecordStore} from '@thunderid/node';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {getLoggedOutSessions, setLogoutRecordStore} from '../loggedOutSessions';
import {setServerStorage} from '../serverStorage';
import SessionManager from '../SessionManager';

const SECRET = 'a-session-secret-that-is-at-least-32-bytes';

const createSession = (ttlSeconds = 60): Promise<string> =>
  SessionManager.createSessionToken(
    'access-token',
    'user-1',
    'session-1',
    'openid',
    ttlSeconds,
    'refresh-token',
    undefined,
    {sid: 'sid-1'},
    3600,
  );

describe('SessionManager with a storage', () => {
  let storage: MemoryCacheStore;

  beforeEach(() => {
    vi.stubEnv('THUNDERID_SESSION_SECRET', SECRET);
    storage = new MemoryCacheStore();
    setServerStorage(storage, {clientId: 'app'});
  });

  afterEach(() => {
    // The storage is shared through the global object, so each test starts without one.
    delete (globalThis as Record<symbol, unknown>)[Symbol.for('thunderid.nextjs.storage')];
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('puts only a reference to the session in the cookie', async () => {
    const cookie: Record<string, unknown> = await SessionCookie.unseal(await createSession(), SECRET);

    expect(Object.keys(cookie).sort()).toEqual(['exp', 'iat', 'sessionId', 'type']);
    expect(cookie).toMatchObject({sessionId: 'session-1', type: 'session-ref'});
    expect(await storage.getData('thunderid:0:app:session:session-1')).toContain('refresh-token');
  });

  it('reads the session back from storage', async () => {
    expect(await SessionManager.verifySessionToken(await createSession())).toMatchObject({
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      sessionId: 'session-1',
      sid: 'sid-1',
      sub: 'user-1',
      type: 'session',
    });
  });

  it('lets a refresh read a session whose access token has expired', async () => {
    const token: string = await createSession(-10);

    await expect(SessionManager.verifySessionToken(token)).rejects.toThrow();
    expect((await SessionManager.verifySessionTokenForRefresh(token)).refreshToken).toBe('refresh-token');
  });

  it('refuses every copy of the cookie once the session has ended', async () => {
    const token: string = await createSession();

    await SessionManager.endSession('session-1');

    await expect(SessionManager.verifySessionToken(token)).rejects.toThrow();
    await expect(SessionManager.verifySessionTokenForRefresh(token)).rejects.toThrow();
  });

  it('still reads a session cookie written before storage was configured', async () => {
    delete (globalThis as Record<symbol, unknown>)[Symbol.for('thunderid.nextjs.storage')];
    const token: string = await createSession();

    setServerStorage(storage, {clientId: 'app'});

    expect((await SessionManager.verifySessionToken(token)).accessToken).toBe('access-token');
  });

  it('records back-channel logouts in the same storage, with no store of their own', async () => {
    await getLoggedOutSessions().record({issuedAt: Math.floor(Date.now() / 1000), sid: 'sid-1'}, 60);

    expect(await storage.getData('thunderid:logout:sid:sid-1')).toContain('expiresAt');
    await expect(SessionManager.verifySessionToken(await createSession())).rejects.toThrow();

    // `MemoryCacheStore` is shared by the whole process, so the record would refuse later tests' sessions.
    await storage.removeData('thunderid:logout:sid:sid-1');
  });

  it('keeps a logout store the application gave, even when it is the one already in use', async () => {
    // The application passes the adapter of the storage the SDK already records logouts in.
    setLogoutRecordStore(toLogoutRecordStore(storage));
    setServerStorage(new MemoryCacheStore(), {clientId: 'other'});

    await getLoggedOutSessions().record({issuedAt: Math.floor(Date.now() / 1000), sid: 'sid-2'}, 60);

    expect(await storage.getData('thunderid:logout:sid:sid-2')).toContain('expiresAt');
  });

  it('reads a session with the options its request captured, whatever registers meanwhile', async () => {
    const token: string = await createSession();
    const captured = {scope: '0:app', storage};

    // Another request registers other storage while this one is in flight.
    setServerStorage(new MemoryCacheStore(), {clientId: 'other'});

    await expect(SessionManager.verifySessionToken(token)).rejects.toThrow();
    expect((await SessionManager.verifySessionToken(token, captured)).accessToken).toBe('access-token');
  });
});
