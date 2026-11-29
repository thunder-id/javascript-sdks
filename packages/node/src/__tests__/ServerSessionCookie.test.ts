// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import type {Storage} from '@thunderid/javascript';
import {afterEach, describe, expect, it, vi} from 'vitest';
import ServerSessionCookie from '../utils/ServerSessionCookie';
import SessionCookie, {SessionCookieError} from '../utils/SessionCookie';

const SECRET = 'a-session-secret-that-is-at-least-32-bytes';
const KEY = 'thunderid:0:_:session:session-1';

interface Entry {
  expiresAt?: number;
  value: string;
}

/**
 * An in-memory `Storage` that honors the time to live.
 */
class TestStorage implements Storage {
  public entries: Map<string, Entry> = new Map<string, Entry>();

  public getData(key: string): Promise<string> {
    const entry: Entry | undefined = this.entries.get(key);

    return Promise.resolve(entry && (entry.expiresAt ?? Infinity) > Date.now() ? entry.value : '{}');
  }

  public removeData(key: string): Promise<void> {
    this.entries.delete(key);

    return Promise.resolve();
  }

  public setData(key: string, value: string, ttlSeconds?: number): Promise<void> {
    this.entries.set(key, {expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined, value});

    return Promise.resolve();
  }
}
const SESSION_TTL = 24 * 60 * 60;

const now = (): number => Math.floor(Date.now() / 1000);

const claims = {
  accessToken: 'the-access-token',
  refreshToken: 'the-refresh-token',
  sessionId: 'session-1',
  sub: 'user-1',
  type: 'session',
};

const codeOf = async (promise: Promise<unknown>): Promise<string | undefined> => {
  try {
    await promise;

    return undefined;
  } catch (error) {
    return error instanceof SessionCookieError ? error.code : 'other';
  }
};

describe('ServerSessionCookie', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the session in the cookie when there is no storage', async () => {
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL);

    expect(await SessionCookie.unseal(token, SECRET)).toMatchObject(claims);
    expect(await ServerSessionCookie.unseal(token, SECRET)).toMatchObject(claims);
  });

  it('puts only a reference in the cookie when there is storage', async () => {
    // The lifetime is asserted to the second, so the clock must not move between `exp` and `iat`.
    vi.useFakeTimers();

    const storage: TestStorage = new TestStorage();
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {storage});
    const cookie: Record<string, unknown> = await SessionCookie.unseal(token, SECRET);

    expect(cookie).toMatchObject({sessionId: 'session-1', type: 'session-ref'});
    expect(cookie).not.toHaveProperty('accessToken');
    expect(cookie).not.toHaveProperty('refreshToken');
    expect(cookie['exp']).toBe((cookie['iat'] as number) + SESSION_TTL);

    const session: Record<string, unknown> = await ServerSessionCookie.unseal(token, SECRET, {storage});

    expect(session).toMatchObject(claims);
    expect(session['exp']).toBeLessThanOrEqual(now() + 3600);
  });

  it('keeps the session under a key namespaced by vendor, for the session lifetime', async () => {
    const setData = vi.fn();
    const storage: Storage = {getData: vi.fn(), removeData: vi.fn(), setData};

    await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {
      scope: '0:app',
      storage,
      vendor: 'acme',
    });

    expect(setData).toHaveBeenCalledWith('acme:0:app:session:session-1', expect.any(String), SESSION_TTL);
  });

  it('refuses a session that is no longer in storage', async () => {
    const storage: TestStorage = new TestStorage();
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {storage});

    await ServerSessionCookie.destroy('session-1', {storage});

    expect(await codeOf(ServerSessionCookie.unseal(token, SECRET, {storage}))).toBe('expired');
  });

  it('refuses a reference cookie when no storage is configured', async () => {
    const storage: TestStorage = new TestStorage();
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {storage});

    expect(await codeOf(ServerSessionCookie.unseal(token, SECRET))).toBe('unsupported');
  });

  it('refuses a stored session that another session id was written over', async () => {
    const storage: TestStorage = new TestStorage();
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {storage});

    await storage.setData(KEY, JSON.stringify({access_token: 'at', claims: {exp: now() + 60, sessionId: 'x'}}));

    expect(await codeOf(ServerSessionCookie.unseal(token, SECRET, {storage}))).toBe('malformed');
  });

  it('applies the access token expiry, which a refresh may ignore', async () => {
    const storage: TestStorage = new TestStorage();
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() - 10, SESSION_TTL, {storage});

    expect(await codeOf(ServerSessionCookie.unseal(token, SECRET, {storage}))).toBe('expired');
    expect(await ServerSessionCookie.unseal(token, SECRET, {ignoreExpiry: true, storage})).toMatchObject(claims);
  });

  it('ends the session when the reference expires, even for a refresh', async () => {
    vi.useFakeTimers();

    const storage: TestStorage = new TestStorage();
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, 60, {storage});

    // The storage keeps the session longer than the cookie, so only the reference has expired.
    await storage.setData(
      KEY,
      JSON.stringify({access_token: 'at', claims: {exp: now() + 3600, sessionId: 'session-1'}}),
    );
    vi.advanceTimersByTime(61 * 1000);

    expect(await codeOf(ServerSessionCookie.unseal(token, SECRET, {ignoreExpiry: true, storage}))).toBe('expired');
  });

  it('still reads a cookie that carries its session after storage is turned on', async () => {
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL);

    expect(await ServerSessionCookie.unseal(token, SECRET, {storage: new TestStorage()})).toMatchObject(claims);
  });

  it('reads the session id from either kind of cookie', async () => {
    const storage: TestStorage = new TestStorage();

    expect(
      await ServerSessionCookie.peekSessionId(
        await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {storage}),
        SECRET,
      ),
    ).toBe('session-1');
    expect(
      await ServerSessionCookie.peekSessionId(
        await ServerSessionCookie.seal(claims, SECRET, now() - 10, SESSION_TTL),
        SECRET,
      ),
    ).toBe('session-1');
    expect(await ServerSessionCookie.peekSessionId('not-a-cookie', SECRET)).toBeUndefined();
  });

  it('keeps one record per session, shared with the client', async () => {
    const storage: TestStorage = new TestStorage();

    // What the client wrote for the session at sign-in.
    await storage.setData(KEY, JSON.stringify({access_token: 'old', device_secret: 'kept', token_type: 'DPoP'}));
    await ServerSessionCookie.seal({...claims, sid: 'sid-1'}, SECRET, now() + 300, SESSION_TTL, {storage});

    const record: Record<string, unknown> = JSON.parse(await storage.getData(KEY)) as Record<string, unknown>;

    expect(record).toMatchObject({
      access_token: 'the-access-token',
      device_secret: 'kept',
      refresh_token: 'the-refresh-token',
      token_type: 'DPoP',
    });
    expect(record['expires_in']).toBe('300');
    expect(record['claims']).toMatchObject({sessionId: 'session-1', sid: 'sid-1', sub: 'user-1', type: 'session'});
    expect(record['claims']).not.toHaveProperty('accessToken');
    expect([...storage.entries.keys()]).toEqual([KEY]);
  });

  it('reads tokens the client refreshed into the record', async () => {
    const storage: TestStorage = new TestStorage();
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {storage});
    const record: Record<string, unknown> = JSON.parse(await storage.getData(KEY)) as Record<string, unknown>;

    await storage.setData(KEY, JSON.stringify({...record, access_token: 'refreshed'}));

    expect((await ServerSessionCookie.unseal(token, SECRET, {storage}))['accessToken']).toBe('refreshed');
  });

  it('records the access token expiry apart from the claims expiry when they differ', async () => {
    const storage: TestStorage = new TestStorage();

    await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {
      accessTokenExpiresAt: now() + 60,
      storage,
    });

    expect((JSON.parse(await storage.getData(KEY)) as {expires_in: string}).expires_in).toBe('60');
  });

  it('refuses the cookie once the client has cleared the session', async () => {
    const storage: TestStorage = new TestStorage();
    const token: string = await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {storage});

    await storage.removeData(KEY);

    expect(await codeOf(ServerSessionCookie.unseal(token, SECRET, {storage}))).toBe('expired');
  });

  it('does not bring back a session a refresh finds ended', async () => {
    const storage: TestStorage = new TestStorage();

    await ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {storage});
    await ServerSessionCookie.destroy('session-1', {storage});

    expect(
      await codeOf(ServerSessionCookie.seal(claims, SECRET, now() + 3600, SESSION_TTL, {existing: true, storage})),
    ).toBe('expired');
    expect(storage.entries.size).toBe(0);
  });
});
