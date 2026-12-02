// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {getSessionStorage, getStorageScope, toLogoutRecordStore} from '@thunderid/node';
import type {ServerSessionOptions, Storage, StorageConfig} from '@thunderid/node';
import {setDefaultLogoutRecordStore} from './loggedOutSessions';

// Next.js bundles the proxy, route handlers and server components separately, so a module-level
// variable would give each its own storage. The global object is the one thing they share in a process.
const SHARED_KEY: unique symbol = Symbol.for('thunderid.nextjs.storage');

type GlobalWithShared = typeof globalThis & {[SHARED_KEY]?: Readonly<ServerSessionOptions>};

/**
 * Where sessions are kept, if the application gave a `storage`, and how their keys are namespaced. A registration
 * replaces the object rather than changing it, so a request that already read it keeps a consistent view while
 * another request registers.
 */
export const getServerSessionOptions = (): Readonly<ServerSessionOptions> =>
  (globalThis as GlobalWithShared)[SHARED_KEY] ?? {};

/**
 * Keeps sessions in the session storage of the application's `storage` from now on, and records back-channel
 * logouts there unless the application gave a store of its own for them. Every entry point that takes a `storage`
 * (`ThunderIDProvider`, `thunderIDProxy()`) calls this, so whichever runs first in a process sets it.
 */
export const setServerStorage = (
  storage: Storage | StorageConfig | undefined,
  options: {applicationId?: string; clientId?: string; vendor?: string} = {},
): void => {
  const sessionStorage: Storage | undefined = getSessionStorage(storage);

  if (!sessionStorage) {
    return;
  }

  (globalThis as GlobalWithShared)[SHARED_KEY] = Object.freeze({
    scope: getStorageScope(0, options.clientId, options.applicationId),
    storage: sessionStorage,
    vendor: options.vendor,
  });
  setDefaultLogoutRecordStore(toLogoutRecordStore(sessionStorage), options.vendor);
};
