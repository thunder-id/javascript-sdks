// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import type {Storage} from '@thunderid/javascript';

/**
 * The part of a Redis client that the storage uses. Both `redis` (node-redis, which names the command
 * `setEx`) and `ioredis` (which names it `setex`) fit, and so does any client with the same commands.
 */
export interface RedisLikeClient {
  del(key: string): Promise<unknown>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  setEx?(key: string, seconds: number, value: string): Promise<unknown>;
  setex?(key: string, seconds: number, value: string): Promise<unknown>;
}

export interface RedisStorageOptions {
  /**
   * Put in front of every key, so several applications can share one Redis database. The SDK already
   * namespaces its keys by vendor, instance and client id, so this is only needed beyond that. Default: none.
   */
  prefix?: string;
}

/**
 * Creates a `Storage` backed by Redis, to pass as the SDK's `storage`. The SDK does not depend on a Redis
 * client: pass the connected client the application already uses. A value written with a time to live is
 * stored with `SETEX`, so Redis drops it on its own.
 *
 * @example
 * ```ts
 * // ioredis
 * import Redis from 'ioredis';
 *
 * const storage = createRedisStorage(new Redis(process.env.REDIS_URL));
 *
 * // node-redis
 * import {createClient} from 'redis';
 *
 * const redis = createClient({url: process.env.REDIS_URL});
 * await redis.connect();
 * const storage = createRedisStorage(redis);
 * ```
 */
const createRedisStorage = (client: RedisLikeClient, options: RedisStorageOptions = {}): Storage => {
  const prefix: string = options.prefix ?? '';
  let setWithExpiry: (key: string, seconds: number, value: string) => Promise<unknown>;

  if (typeof client.setEx === 'function') {
    setWithExpiry = (key: string, seconds: number, value: string): Promise<unknown> =>
      client.setEx!(key, seconds, value);
  } else if (typeof client.setex === 'function') {
    setWithExpiry = (key: string, seconds: number, value: string): Promise<unknown> =>
      client.setex!(key, seconds, value);
  } else {
    throw new TypeError('The Redis client has neither `setEx` (node-redis) nor `setex` (ioredis).');
  }

  return {
    // A missing key reads as an empty object, as it does in the SDK's in-memory storage.
    getData: async (key: string): Promise<string> => (await client.get(`${prefix}${key}`)) ?? '{}',
    removeData: async (key: string): Promise<void> => {
      await client.del(`${prefix}${key}`);
    },
    setData: async (key: string, value: string, ttlSeconds?: number): Promise<void> => {
      if (ttlSeconds !== undefined && ttlSeconds > 0) {
        await setWithExpiry(`${prefix}${key}`, Math.ceil(ttlSeconds), value);

        return;
      }

      await client.set(`${prefix}${key}`, value);
    },
  };
};

export default createRedisStorage;
