// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {Storage, StorageConfig, Stores, getStorageKey} from '@thunderid/javascript';
import MemoryCacheStore from './MemoryCacheStore';

export interface CategorizedStorageOptions {
  /** The client's storage scope (see `getStorageScope`): its instance id, and its client id when it has one. */
  scope: string;
  /**
   * How long session and transient data are kept after they were last written, in seconds: the session cookie's
   * max age. A sign-in in progress is kept for 15 minutes, and persisted data until it is removed.
   */
  sessionTtlSeconds?: number;
  /** The vendor the SDK runs under, which namespaces every key. */
  vendor?: string;
}

/**
 * Tells a `StorageConfig` from a single `Storage`.
 */
export const isStorage = (storage: Storage | StorageConfig | undefined): storage is Storage =>
  typeof (storage as Storage | undefined)?.getData === 'function';

/**
 * The storage that holds sessions, from either form of the `storage` option, or `undefined` when there is none.
 */
export const getSessionStorage = (storage: Storage | StorageConfig | undefined): Storage | undefined =>
  isStorage(storage) ? storage : storage?.session;

// Built from the client's own configuration on every instance, so they stay in this process. The configuration
// holds the client secret, which has no business in a shared store.
const LOCAL_STORES: string[] = [Stores.ConfigData, Stores.OIDCProviderMetaData];

// Kept for the whole client rather than for one session, such as the flag that says the provider metadata above
// was loaded. It describes this process, so it stays with that metadata: shared, it would tell another instance
// the metadata is loaded when that instance has none.
const LOCAL_WHEN_UNSCOPED: string[] = [Stores.TemporaryData, Stores.SessionStateData];

// How long a sign-in in progress is kept: as long as the cookie that carries it in the browser. It holds the PKCE
// verifier, which is only needed until the code is exchanged.
const SIGN_IN_TTL_SECONDS: number = 15 * 60;

// Store segments as plain strings, since a key's segment is read back as one.
const PERSISTED: string = Stores.PersistedData;
const SESSION_STATE: string = Stores.SessionStateData;
const TRANSIENT: string = Stores.TemporaryData;

/**
 * The client's `Storage`, built from the application's `storage` option. Each key goes to the storage of its kind:
 * `session`, `sessionState`, `transient` or `persisted`. A kind the application left out goes to the `session`
 * storage, and without one, to memory. The client's configuration, the provider's metadata, and the client-wide
 * state that goes with them always stay in the memory of this process.
 */
class CategorizedStorage implements Storage {
  private local: Map<string, string> = new Map<string, string>();

  private prefix: string;

  private sessionTtlSeconds?: number;

  private storages: Required<StorageConfig>;

  public constructor(storage: Storage | StorageConfig | undefined, options: CategorizedStorageOptions) {
    const session: Storage = getSessionStorage(storage) ?? new MemoryCacheStore();
    const config: StorageConfig = isStorage(storage) ? {} : (storage ?? {});

    this.storages = {
      persisted: config.persisted ?? session,
      session,
      sessionState: config.sessionState ?? session,
      transient: config.transient ?? session,
    };
    this.sessionTtlSeconds = options.sessionTtlSeconds;
    this.prefix = getStorageKey(options.vendor, options.scope, '');
  }

  public async getData(key: string): Promise<string> {
    const store: string = this.storeOf(key);

    if (this.isLocal(key, store)) {
      return this.local.get(key) ?? '{}';
    }

    return this.storageOf(store).getData(key);
  }

  public async removeData(key: string): Promise<void> {
    const store: string = this.storeOf(key);

    if (this.isLocal(key, store)) {
      this.local.delete(key);

      return;
    }

    await this.storageOf(store).removeData(key);
  }

  public async setData(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const store: string = this.storeOf(key);

    if (this.isLocal(key, store)) {
      this.local.set(key, value);

      return;
    }

    await this.storageOf(store).setData(key, value, ttlSeconds ?? this.ttlOf(store));
  }

  private ttlOf(store: string): number | undefined {
    switch (store) {
      case PERSISTED:
        return undefined;
      case SESSION_STATE:
        return SIGN_IN_TTL_SECONDS;
      default:
        return this.sessionTtlSeconds;
    }
  }

  private isLocal(key: string, store: string): boolean {
    return (
      // A key outside this client's namespace is not one the SDK shares, so it never reaches a shared storage.
      !key.startsWith(this.prefix) ||
      LOCAL_STORES.includes(store) ||
      (LOCAL_WHEN_UNSCOPED.includes(store) && key === `${this.prefix}${store}`)
    );
  }

  /**
   * The store segment of a key: `session` in `thunderid:0:CONSOLE:session:<session id>`.
   */
  private storeOf(key: string): string {
    return key.startsWith(this.prefix) ? key.slice(this.prefix.length).split(':')[0] : '';
  }

  private storageOf(store: string): Storage {
    switch (store) {
      case SESSION_STATE:
        return this.storages.sessionState;
      case TRANSIENT:
        return this.storages.transient;
      case PERSISTED:
        return this.storages.persisted;
      default:
        return this.storages.session;
    }
  }
}

export default CategorizedStorage;
