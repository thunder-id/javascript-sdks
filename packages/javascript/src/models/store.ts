// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {OIDCEndpoints} from './oidc-endpoints';

/**
 * Interface representing a key-value storage mechanism.
 * Implementations can include various storage backends like browser storage,
 * memory cache, or distributed caches like Redis or Memcached.
 */
export interface Storage {
  /**
   * Retrieves a value by its key.
   *
   * @param key - The key of the value to retrieve
   * @returns A promise that resolves with the stored value, or with `'{}'` (or `null`) when there is none
   * @throws Error only when the read itself fails. A missing key is not an error, so a failure can never be
   * mistaken for a missing value, such as a missing back-channel logout record.
   */
  getData(key: string): Promise<string>;

  /**
   * Removes a value from the store.
   *
   * @param key - The key of the value to remove
   * @returns A promise that resolves when the value is successfully removed
   * @throws Error if removal fails or the key doesn't exist
   */
  removeData(key: string): Promise<void>;

  /**
   * Stores a value with the specified key.
   *
   * @param key - The unique identifier for the stored value
   * @param value - The string value to store
   * @param ttlSeconds - How long the value is needed. A store that can expire values should drop it after
   * that; one that cannot may ignore it. When it is left out, the value is kept until it is removed.
   * @returns A promise that resolves when the value is successfully stored
   * @throws Error if storage operation fails
   */
  setData(key: string, value: string, ttlSeconds?: number): Promise<void>;
}

/**
 * A storage for each kind of data the SDK keeps, for an application that wants them in different places.
 * A kind left out is kept in the `session` storage.
 */
export interface StorageConfig {
  /** Data kept across sign-outs, such as the application id. */
  persisted?: Storage;
  /** Tokens and everything else tied to a signed-in session. */
  session?: Storage;
  /** A sign-in in progress: the PKCE verifier, `state`, and the `authId` of an embedded flow. */
  sessionState?: Storage;
  /** Short-lived data, such as flags set while a request is handled. */
  transient?: Storage;
}

/**
 * Represents the possible value types that can be stored in the temporary data storage.
 */
export type TemporaryStoreValue = string | string[] | boolean | number | OIDCEndpoints;

/**
 * Represents a key-value store for temporary data storage.
 */
export type TemporaryStore = Record<string, TemporaryStoreValue>;

/**
 * Represents a key-value store for a sign-in in progress.
 */
export type SessionStateStore = Record<string, TemporaryStoreValue>;

/**
 * Enum representing different types of data stores used in the application.
 */
export enum Stores {
  /**
   * Store for configuration data that defines the application's behavior and settings.
   */
  ConfigData = 'config',

  /**
   * Store for OpenID Connect provider metadata, including endpoints and configuration.
   */
  OIDCProviderMetaData = 'provider-metadata',

  /**
   * Store for persisted data that needs to be retained across sessions and application restarts.
   */
  PersistedData = 'persisted',

  /**
   * Store for user session-related data like tokens and authentication state.
   */
  SessionData = 'session',

  /**
   * Store for temporary data that needs to persist only for a short duration.
   */
  TemporaryData = 'transient',

  /**
   * Store for a sign-in in progress (the PKCE verifier, `state`, the `authId` of an embedded flow). It has to
   * survive the redirect to the authorization server and back, and a magic link opened in another tab, so a
   * browser keeps it in local storage when it has one. Elsewhere it goes to the configured storage.
   */
  SessionStateData = 'session-state',
}
