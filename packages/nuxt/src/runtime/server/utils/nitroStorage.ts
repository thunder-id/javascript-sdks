// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import type {Storage, StorageConfig} from '@thunderid/node';
import {useStorage} from 'nitropack/runtime';
import type {ThunderIDNuxtStorage} from '../../types';

/**
 * A `Storage` over a Nitro storage mount point, so the application's own storage driver (for example
 * unstorage's Redis driver) decides where the data lives and which instances share it.
 */
export function fromNitroStorage(mount: string): Storage {
  const storage: ReturnType<typeof useStorage> = useStorage(mount);

  return {
    getData: async (key: string): Promise<string> => {
      // A driver may hand the value back already parsed. A missing key reads as an empty object, as it
      // does in the SDK's in-memory storage.
      const value: unknown = await storage.getItem(key);

      if (value === null || value === undefined) {
        return '{}';
      }

      return typeof value === 'string' ? value : JSON.stringify(value);
    },
    removeData: (key: string): Promise<void> => storage.removeItem(key),
    setData: (key: string, value: string, ttlSeconds?: number): Promise<void> =>
      storage.setItem(key, value, ttlSeconds ? {ttl: ttlSeconds} : undefined),
  };
}

/**
 * The Nitro storage mount that holds sessions, from either form of `thunderid.storage`.
 */
export function getSessionMount(storage: ThunderIDNuxtStorage | undefined): string | undefined {
  const mount: string | undefined = typeof storage === 'string' ? storage : storage?.session;

  // An empty mount name, as an unset environment variable leaves it, means no mount.
  if (!mount) {
    return undefined;
  }

  return mount;
}

/**
 * Turns `thunderid.storage` into the SDK's `storage` option, or `undefined` when it names no mount.
 */
export function fromNitroStorageConfig(storage: ThunderIDNuxtStorage | undefined): StorageConfig | undefined {
  if (!storage) {
    return undefined;
  }
  if (typeof storage === 'string') {
    return {session: fromNitroStorage(storage)};
  }

  const config: StorageConfig = {};

  (['persisted', 'session', 'sessionState', 'transient'] as const).forEach((kind: keyof StorageConfig): void => {
    if (storage[kind]) {
      config[kind] = fromNitroStorage(storage[kind]);
    }
  });

  return Object.keys(config).length > 0 ? config : undefined;
}
