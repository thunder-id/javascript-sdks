// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {Storage, StorageManager, getStorageScope} from '@thunderid/javascript';
import {afterEach, describe, expect, it, vi} from 'vitest';
import CategorizedStorage from '../stores/CategorizedStorage';
import createRedisStorage, {RedisLikeClient} from '../stores/createRedisStorage';
import MemoryCacheStore from '../stores/MemoryCacheStore';
import {toLogoutRecordStore} from '../utils/LoggedOutSessions';
import ServerSessionCookie from '../utils/ServerSessionCookie';

interface Entry {
  expiresAt?: number;
  value: string;
}

/**
 * A stand-in for a Redis client: a map with expiring keys, behind the commands the adapter uses.
 */
const fakeRedis = (flavour: 'ioredis' | 'node-redis'): RedisLikeClient & {data: Map<string, Entry>} => {
  const data = new Map<string, Entry>();
  const setWithExpiry = (key: string, seconds: number, value: string): Promise<string> => {
    data.set(key, {expiresAt: Date.now() + seconds * 1000, value});

    return Promise.resolve('OK');
  };

  return {
    data,
    del: (key: string): Promise<number> => Promise.resolve(data.delete(key) ? 1 : 0),
    get: (key: string): Promise<string | null> => {
      const entry = data.get(key);

      return Promise.resolve(
        entry && (entry.expiresAt === undefined || entry.expiresAt > Date.now()) ? entry.value : null,
      );
    },
    set: (key: string, value: string): Promise<string> => {
      data.set(key, {value});

      return Promise.resolve('OK');
    },
    ...(flavour === 'node-redis' ? {setEx: setWithExpiry} : {setex: setWithExpiry}),
  };
};

/**
 * A storage that records what it was given.
 */
const recordingStorage = (): Storage & {data: Map<string, string>; setData: ReturnType<typeof vi.fn>} => {
  const data = new Map<string, string>();

  return {
    data,
    getData: (key: string): Promise<string> => Promise.resolve(data.get(key) ?? '{}'),
    removeData: (key: string): Promise<void> => {
      data.delete(key);

      return Promise.resolve();
    },
    setData: vi.fn((key: string, value: string): Promise<void> => {
      data.set(key, value);

      return Promise.resolve();
    }),
  };
};

describe('MemoryCacheStore', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('drops a value once its time to live has passed', async () => {
    vi.useFakeTimers();

    const store: MemoryCacheStore = new MemoryCacheStore();

    await store.setData('ttl-key', '1', 10);
    vi.advanceTimersByTime(9 * 1000);
    expect(await store.getData('ttl-key')).toBe('1');

    vi.advanceTimersByTime(2 * 1000);
    expect(await store.getData('ttl-key')).toBe('{}');
  });
});

describe('MemoryCacheStore timers', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts no timer for a time to live, so a script that signs in can still exit', async () => {
    vi.useFakeTimers();

    await new MemoryCacheStore().setData('timer-key', '1', 86400);

    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('createRedisStorage', () => {
  it.each(['ioredis', 'node-redis'] as const)('works with a %s client', async (flavour: 'ioredis' | 'node-redis') => {
    const client = fakeRedis(flavour);
    const storage: Storage = createRedisStorage(client, {prefix: 'app1:'});

    await storage.setData('a', '1', 30);
    await storage.setData('b', '2');

    expect(client.data.get('app1:a')?.expiresAt).toBeGreaterThan(Date.now());
    expect(client.data.get('app1:b')?.expiresAt).toBeUndefined();
    expect(await storage.getData('a')).toBe('1');

    await storage.removeData('a');
    expect(await storage.getData('a')).toBe('{}');
  });

  it('refuses a client that cannot set a key with an expiry', () => {
    const client: RedisLikeClient = fakeRedis('ioredis');

    delete client.setex;

    expect(() => createRedisStorage(client)).toThrow(TypeError);
  });
});

describe('CategorizedStorage', () => {
  const options = {scope: '0:app', sessionTtlSeconds: 600};

  it('shares sessions through one storage and keeps the configuration in this process', async () => {
    const shared = recordingStorage();
    const first = new StorageManager<unknown>('0:app', new CategorizedStorage(shared, options));
    const second = new StorageManager<unknown>('0:app', new CategorizedStorage(shared, options));

    await first.setConfigData({clientId: 'app', clientSecret: 'secret'} as never);
    await first.setSessionData({access_token: 'at'} as never, 'session-1');

    expect((await second.getSessionData('session-1')).access_token).toBe('at');
    // The configuration, with its client secret, never reached the shared storage.
    expect(await second.getConfigData()).toEqual({});
    expect([...shared.data.keys()]).toEqual(['thunderid:0:app:session:session-1']);
    expect(shared.setData).toHaveBeenCalledWith('thunderid:0:app:session:session-1', expect.any(String), 600);

    await second.removeSessionData('session-1');
    expect(await first.getSessionData('session-1')).toEqual({});
  });

  it('sends each kind of data to its own storage, and a kind left out to the session storage', async () => {
    const session = recordingStorage();
    const transient = recordingStorage();
    const persisted = recordingStorage();
    const manager = new StorageManager<unknown>(
      '0:app',
      new CategorizedStorage({persisted, session, transient}, options),
    );

    await manager.setSessionData({access_token: 'at'} as never, 's1');
    await manager.setTemporaryDataParameter('flag', true, 's1');
    await manager.setPersistedData({applicationId: 'app-id'} as never);
    await manager.setSessionStateDataParameter('pkce_code_verifier#0', 'verifier', 's1');

    expect([...session.data.keys()].sort()).toEqual(['thunderid:0:app:session-state:s1', 'thunderid:0:app:session:s1']);
    expect([...transient.data.keys()]).toEqual(['thunderid:0:app:transient:s1']);
    expect([...persisted.data.keys()]).toEqual(['thunderid:0:app:persisted']);
    // Persisted data is kept until it is removed.
    expect(persisted.setData).toHaveBeenCalledWith('thunderid:0:app:persisted', expect.any(String), undefined);
  });
});

describe('toLogoutRecordStore', () => {
  it('records logouts in the storage, where every instance sharing it sees them', async () => {
    const storage = recordingStorage();
    const records = toLogoutRecordStore(storage);

    expect(toLogoutRecordStore(storage)).toBe(records);
    expect(await records.get('missing')).toBeUndefined();

    await records.set('thunderid:logout:sid:s1', '{"expiresAt":1}', 60);

    expect(storage.setData).toHaveBeenCalledWith('thunderid:logout:sid:s1', '{"expiresAt":1}', 60);
    expect(await records.get('thunderid:logout:sid:s1')).toBe('{"expiresAt":1}');
  });
});

describe('CategorizedStorage client-wide state', () => {
  it('keeps client-wide transient data in this process, with the provider metadata it describes', async () => {
    const shared = recordingStorage();
    const manager = new StorageManager<unknown>('0:app', new CategorizedStorage(shared, {scope: '0:app'}));

    await manager.setTemporaryDataParameter('op_config_initiated', true);
    await manager.setTemporaryDataParameter('pkce_code_verifier#0', 'verifier', 'session-1');

    expect([...shared.data.keys()]).toEqual(['thunderid:0:app:transient:session-1']);
    expect(await manager.getTemporaryDataParameter('op_config_initiated')).toBe(true);
  });
});

describe('one record per session', () => {
  it('lets the client and the reference cookie share the session record', async () => {
    const shared = recordingStorage();
    const scope: string = getStorageScope(0, 'app');
    const manager = new StorageManager<unknown>(scope, new CategorizedStorage(shared, {scope, sessionTtlSeconds: 600}));
    const secret = 'a-session-secret-that-is-at-least-32-bytes';

    // The client stores the token response at sign-in, then the SDK seals the reference cookie.
    await manager.setSessionData({access_token: 'at', refresh_token: 'rt'} as never, 'session-1');
    const cookie: string = await ServerSessionCookie.seal(
      {accessToken: 'at', sessionId: 'session-1', sub: 'user-1', type: 'session'},
      secret,
      Math.floor(Date.now() / 1000) + 300,
      600,
      {scope, storage: shared},
    );

    expect([...shared.data.keys()]).toEqual(['thunderid:0:app:session:session-1']);
    expect((await ServerSessionCookie.unseal(cookie, secret, {scope, storage: shared}))['refreshToken']).toBe('rt');

    // Clearing the client's session, as back-channel logout does, ends the cookie's session too.
    await manager.removeSessionData('session-1');
    await expect(ServerSessionCookie.unseal(cookie, secret, {scope, storage: shared})).rejects.toThrow();
  });
});

describe('CategorizedStorage lifetimes and namespace', () => {
  it('keeps a sign-in in progress for 15 minutes, and honours a time to live the caller gives', async () => {
    const shared = recordingStorage();
    const storage = new CategorizedStorage(shared, {scope: '0:app', sessionTtlSeconds: 600});

    await storage.setData('thunderid:0:app:session-state:s1', '{}');
    await storage.setData('thunderid:0:app:session:s1', '{}', 30);

    expect(shared.setData).toHaveBeenCalledWith('thunderid:0:app:session-state:s1', '{}', 900);
    expect(shared.setData).toHaveBeenCalledWith('thunderid:0:app:session:s1', '{}', 30);
  });

  it('never sends a key outside its namespace to the shared storage', async () => {
    const shared = recordingStorage();
    const storage = new CategorizedStorage(shared, {scope: '0:app', vendor: 'acme'});

    // A client built with another vendor than its storage would write its configuration under this key.
    await storage.setData('thunderid:0:app:config', '{"clientSecret":"secret"}');

    expect(shared.data.size).toBe(0);
    expect(await storage.getData('thunderid:0:app:config')).toContain('secret');
  });
});

describe('failed reads', () => {
  const failing: Storage = {
    getData: (): Promise<string> => Promise.reject(new Error('connection lost')),
    removeData: (): Promise<void> => Promise.resolve(),
    setData: (): Promise<void> => Promise.resolve(),
  };

  it('are not taken for a missing logout record, so a revoked session is not let through', async () => {
    await expect(toLogoutRecordStore(failing).get('thunderid:logout:sid:s1')).rejects.toThrow('connection lost');
  });

  it('are not taken for a missing session', async () => {
    const secret = 'a-session-secret-that-is-at-least-32-bytes';
    const cookie: string = await ServerSessionCookie.seal(
      {sessionId: 's1', type: 'session'},
      secret,
      Math.floor(Date.now() / 1000) + 60,
      60,
      {storage: recordingStorage()},
    );

    await expect(ServerSessionCookie.unseal(cookie, secret, {storage: failing})).rejects.toThrow('connection lost');
  });
});
