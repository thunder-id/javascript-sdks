// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {Storage} from '@thunderid/javascript';
import cache from 'memory-cache';

// When each value expires, in milliseconds. Checked when the value is read, instead of handing the time to live to
// `memory-cache`, which would start a timer per value: a pending timer keeps the Node.js process alive, so a script
// that signs in would not exit until its session expired.
const expiries: Map<string, number> = new Map<string, number>();

/**
 * In-memory key-value store backed by `memory-cache`.
 * Used as the default storage when no custom store is provided to `ThunderIDNodeClient`.
 * Values are lost when the process restarts and are not shared between instances.
 */
class MemoryCacheStore implements Storage {
  public async setData(key: string, value: string, ttlSeconds?: number): Promise<void> {
    cache.put(key, value);

    if (ttlSeconds !== undefined && ttlSeconds > 0) {
      expiries.set(key, Date.now() + ttlSeconds * 1000);
    } else {
      expiries.delete(key);
    }
  }

  public async getData(key: string): Promise<string> {
    const expiresAt: number | undefined = expiries.get(key);

    if (expiresAt !== undefined && expiresAt <= Date.now()) {
      cache.del(key);
      expiries.delete(key);
    }

    return cache.get(key) ?? '{}';
  }

  public async removeData(key: string): Promise<void> {
    cache.del(key);
    expiries.delete(key);
  }
}

export default MemoryCacheStore;
