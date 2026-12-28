// Copyright 2020-2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {AuthClientConfig} from './models/config';
import {HeldFlowSession} from './models/embedded-flow';
import {OIDCDiscoveryApiResponse} from './models/oidc-discovery';
import {SessionData} from './models/session';
import {Stores, Storage, TemporaryStore, SessionStateStore, TemporaryStoreValue} from './models/store';
import VendorConstants from './constants/VendorConstants';
import logger from './utils/logger';
import {getStorageKey} from './utils/storageKeys';

type PartialData<T> = Partial<
  AuthClientConfig<T> | OIDCDiscoveryApiResponse | SessionData | TemporaryStore | SessionStateStore
>;

class StorageManager<T> {
  protected id: string;

  protected store: Storage;

  protected vendor: string;

  protected flowScope: string;

  /**
   * @param flowScope - The storage scope of what a flow keeps under its execution. Set when `instanceID` names an
   *   application that a later page load, such as the return from an identity provider, may not name.
   */
  public constructor(
    instanceID: string,
    store: Storage,
    vendor: string = VendorConstants.VENDOR_PREFIX,
    flowScope: string = instanceID,
  ) {
    this.id = instanceID;
    this.store = store;
    this.vendor = vendor;
    this.flowScope = flowScope;
  }

  protected async setDataInBulk(key: string, data: PartialData<T>): Promise<void> {
    const existingDataJSON: string = (await this.store.getData(key)) ?? null;
    const existingData: PartialData<T> = existingDataJSON && JSON.parse(existingDataJSON);

    const dataToBeSaved: PartialData<T> = {...existingData, ...data};
    const dataToBeSavedJSON: string = JSON.stringify(dataToBeSaved);

    await this.store.setData(key, dataToBeSavedJSON);
  }

  protected async setValue(
    key: string,
    attribute: keyof AuthClientConfig<T> | keyof OIDCDiscoveryApiResponse | keyof SessionData | keyof TemporaryStore,
    value: TemporaryStoreValue,
  ): Promise<void> {
    const existingDataJSON: string = (await this.store.getData(key)) ?? null;
    const existingData: PartialData<T> = existingDataJSON && JSON.parse(existingDataJSON);

    const dataToBeSaved: PartialData<T> = {...existingData, [attribute]: value};
    const dataToBeSavedJSON: string = JSON.stringify(dataToBeSaved);

    await this.store.setData(key, dataToBeSavedJSON);
  }

  protected async removeValue(
    key: string,
    attribute: keyof AuthClientConfig<T> | keyof OIDCDiscoveryApiResponse | keyof SessionData | keyof TemporaryStore,
  ): Promise<void> {
    const existingDataJSON: string = (await this.store.getData(key)) ?? null;
    const existingData: PartialData<T> = existingDataJSON && JSON.parse(existingDataJSON);

    const dataToBeSaved: PartialData<T> = {...existingData};

    delete dataToBeSaved[attribute];

    const dataToBeSavedJSON: string = JSON.stringify(dataToBeSaved);

    await this.store.setData(key, dataToBeSavedJSON);
  }

  /**
   * The key a value is kept under: `<vendor>:<scope>:<store>[:<userId>]`, such as
   * `thunderid:0:CONSOLE:session:<session id>`. See `getStorageKey`.
   *
   * @param scope - Reads another instance's data, given as its storage scope (see `getStorageScope`).
   */
  protected resolveKey(store: Stores | string, userId?: string, scope?: string): string {
    return getStorageKey(this.vendor, scope ?? this.id, store, userId);
  }

  protected static isLocalStorageAvailable(): boolean {
    // Outside a browser window, do not touch `localStorage`: Node.js defines it as an experimental
    // global, and reading it prints a warning (and, when enabled, shares it across every session).
    if (typeof window === 'undefined') {
      return false;
    }

    try {
      const testValue = '__AUTH_SDK_STORAGE_TEST__';

      localStorage.setItem(testValue, testValue);
      localStorage.removeItem(testValue);

      return true;
    } catch (error) {
      return false;
    }
  }

  public async setConfigData(config: Partial<AuthClientConfig<T>>): Promise<void> {
    await this.setDataInBulk(this.resolveKey(Stores.ConfigData), config);
  }

  public async setOIDCProviderMetaData(oidcProviderMetaData: Partial<OIDCDiscoveryApiResponse>): Promise<void> {
    await this.setDataInBulk(this.resolveKey(Stores.OIDCProviderMetaData), oidcProviderMetaData);
  }

  public async setTemporaryData(temporaryData: Partial<TemporaryStore>, userId?: string): Promise<void> {
    await this.setDataInBulk(this.resolveKey(Stores.TemporaryData, userId), temporaryData);
  }

  public async setSessionStateData(sessionStateData: Partial<SessionStateStore>, userId?: string): Promise<void> {
    const resolvedKey = this.resolveKey(Stores.SessionStateData, userId);

    if (StorageManager.isLocalStorageAvailable()) {
      const existingDataJSON = localStorage.getItem(resolvedKey);
      const existingData: Partial<SessionStateStore> = existingDataJSON ? JSON.parse(existingDataJSON) : {};
      const dataToBeSaved = {...existingData, ...sessionStateData};
      localStorage.setItem(resolvedKey, JSON.stringify(dataToBeSaved));
    } else {
      await this.setDataInBulk(resolvedKey, sessionStateData);
    }
  }

  public async setSessionData(sessionData: Partial<SessionData>, userId?: string): Promise<void> {
    await this.setDataInBulk(this.resolveKey(Stores.SessionData, userId), sessionData);
  }

  public async setCustomData<K>(key: string, customData: Partial<K>, userId?: string): Promise<void> {
    await this.setDataInBulk(this.resolveKey(key, userId), customData);
  }

  public async getConfigData(userId?: string): Promise<AuthClientConfig<T>> {
    return JSON.parse((await this.store.getData(this.resolveKey(Stores.ConfigData, userId))) ?? null);
  }

  public async loadOpenIDProviderConfiguration(): Promise<OIDCDiscoveryApiResponse> {
    return JSON.parse((await this.store.getData(this.resolveKey(Stores.OIDCProviderMetaData))) ?? null);
  }

  public async getTemporaryData(userId?: string): Promise<TemporaryStore> {
    const data: string = await this.store.getData(this.resolveKey(Stores.TemporaryData, userId));
    if (data) {
      try {
        return JSON.parse(data);
      } catch (error) {
        logger.error(
          `StorageManager: Failed to parse temporary data for key ${this.resolveKey(Stores.TemporaryData, userId)}`,
          error,
        );
        return {};
      }
    }
    return {};
  }

  public async getSessionStateData(userId?: string): Promise<SessionStateStore> {
    const resolvedKey = this.resolveKey(Stores.SessionStateData, userId);

    if (StorageManager.isLocalStorageAvailable()) {
      const storeDataJSON = localStorage.getItem(resolvedKey);
      if (storeDataJSON) {
        try {
          return JSON.parse(storeDataJSON);
        } catch (error) {
          logger.error(
            `StorageManager: Failed to parse session state from local storage for key ${resolvedKey}`,
            error,
          );
          return {};
        }
      }
      return {};
    }

    const storeDataJSON: string | null = (await this.store.getData(resolvedKey)) ?? null;
    if (storeDataJSON) {
      try {
        return JSON.parse(storeDataJSON);
      } catch (error) {
        logger.error(`StorageManager: Failed to parse session state from store for key ${resolvedKey}`, error);
        return {};
      }
    }
    return {};
  }

  public async getPersistedData(userId?: string): Promise<TemporaryStore> {
    return JSON.parse((await this.store.getData(this.resolveKey(Stores.PersistedData, userId))) ?? null);
  }

  public async setPersistedData(persistedData: Partial<TemporaryStore>, userId?: string): Promise<void> {
    await this.setDataInBulk(this.resolveKey(Stores.PersistedData, userId), persistedData);
  }

  public async getSessionData(userId?: string, scope?: string): Promise<SessionData> {
    return JSON.parse((await this.store.getData(this.resolveKey(Stores.SessionData, userId, scope))) ?? null);
  }

  public async getCustomData<K>(key: string, userId?: string): Promise<K> {
    return JSON.parse((await this.store.getData(this.resolveKey(key, userId))) ?? null);
  }

  public async removeCustomData(key: string, userId?: string): Promise<void> {
    await this.store.removeData(this.resolveKey(key, userId));
  }

  public setSessionStatus(status: string): void {
    // Using local storage to store the session status as it is required to be available across tabs.
    if (StorageManager.isLocalStorageAvailable()) {
      localStorage.setItem(`${this.vendor}-session-active`, status);
    }
  }

  public getSessionStatus(): string {
    return StorageManager.isLocalStorageAvailable()
      ? (localStorage.getItem(`${this.vendor}-session-active`) ?? '')
      : '';
  }

  public removeSessionStatus(): void {
    if (StorageManager.isLocalStorageAvailable()) {
      localStorage.removeItem(`${this.vendor}-session-active`);
    }
  }

  public async removeConfigData(): Promise<void> {
    await this.store.removeData(this.resolveKey(Stores.ConfigData));
  }

  public async removeOIDCProviderMetaData(): Promise<void> {
    await this.store.removeData(this.resolveKey(Stores.OIDCProviderMetaData));
  }

  public async removeTemporaryData(userId?: string): Promise<void> {
    await this.store.removeData(this.resolveKey(Stores.TemporaryData, userId));
  }

  public async removeSessionStateData(userId?: string): Promise<void> {
    const resolvedKey = this.resolveKey(Stores.SessionStateData, userId);

    if (StorageManager.isLocalStorageAvailable()) {
      localStorage.removeItem(resolvedKey);
    } else {
      await this.store.removeData(resolvedKey);
    }
  }

  public async removeSessionData(userId?: string): Promise<void> {
    await this.store.removeData(this.resolveKey(Stores.SessionData, userId));
  }

  public async getConfigDataParameter(key: keyof AuthClientConfig<T>): Promise<TemporaryStoreValue> {
    const data: string = await this.store.getData(this.resolveKey(Stores.ConfigData));

    return data && JSON.parse(data)[key];
  }

  public async getOIDCProviderMetaDataParameter(key: keyof OIDCDiscoveryApiResponse): Promise<TemporaryStoreValue> {
    const data: string = await this.store.getData(this.resolveKey(Stores.OIDCProviderMetaData));

    return data && JSON.parse(data)[key];
  }

  public async getTemporaryDataParameter(key: keyof TemporaryStore, userId?: string): Promise<TemporaryStoreValue> {
    const data: string = await this.store.getData(this.resolveKey(Stores.TemporaryData, userId));
    return data && JSON.parse(data)[key];
  }

  public async getSessionStateDataParameter(
    key: keyof SessionStateStore,
    userId?: string,
  ): Promise<TemporaryStoreValue> {
    const resolvedKey = this.resolveKey(Stores.SessionStateData, userId);

    if (StorageManager.isLocalStorageAvailable()) {
      const existingDataJSON = localStorage.getItem(resolvedKey);
      const existingData = existingDataJSON ? JSON.parse(existingDataJSON) : {};
      return existingData[key];
    }

    const data: string = await this.store.getData(resolvedKey);
    return data && JSON.parse(data)[key];
  }

  public async getSessionDataParameter(key: keyof SessionData, userId?: string): Promise<TemporaryStoreValue> {
    const data: string = await this.store.getData(this.resolveKey(Stores.SessionData, userId));

    return data && JSON.parse(data)[key];
  }

  public async setConfigDataParameter(key: keyof AuthClientConfig<T>, value: TemporaryStoreValue): Promise<void> {
    await this.setValue(this.resolveKey(Stores.ConfigData), key, value);
  }

  public async setOIDCProviderMetaDataParameter(
    key: keyof OIDCDiscoveryApiResponse,
    value: TemporaryStoreValue,
  ): Promise<void> {
    await this.setValue(this.resolveKey(Stores.OIDCProviderMetaData), key, value);
  }

  public async setTemporaryDataParameter(
    key: keyof TemporaryStore,
    value: TemporaryStoreValue,
    userId?: string,
  ): Promise<void> {
    await this.setValue(this.resolveKey(Stores.TemporaryData, userId), key, value);
  }

  public async setSessionStateDataParameter(
    key: keyof SessionStateStore,
    value: TemporaryStoreValue,
    userId?: string,
  ): Promise<void> {
    const resolvedKey = this.resolveKey(Stores.SessionStateData, userId);

    if (StorageManager.isLocalStorageAvailable()) {
      const existingDataJSON = localStorage.getItem(resolvedKey);
      const existingData = existingDataJSON ? JSON.parse(existingDataJSON) : {};
      const dataToBeSaved = {...existingData, [key]: value};
      localStorage.setItem(resolvedKey, JSON.stringify(dataToBeSaved));
    } else {
      await this.setValue(resolvedKey, key, value);
    }
  }

  public async setSessionDataParameter(
    key: keyof SessionData,
    value: TemporaryStoreValue,
    userId?: string,
  ): Promise<void> {
    await this.setValue(this.resolveKey(Stores.SessionData, userId), key, value);
  }

  public async removeConfigDataParameter(key: keyof AuthClientConfig<T>): Promise<void> {
    await this.removeValue(this.resolveKey(Stores.ConfigData), key);
  }

  public async removeOIDCProviderMetaDataParameter(key: keyof OIDCDiscoveryApiResponse): Promise<void> {
    await this.removeValue(this.resolveKey(Stores.OIDCProviderMetaData), key);
  }

  public async removeTemporaryDataParameter(key: keyof TemporaryStore, userId?: string): Promise<void> {
    await this.removeValue(this.resolveKey(Stores.TemporaryData, userId), key);
  }

  public async removeSessionStateDataParameter(key: keyof SessionStateStore, userId?: string): Promise<void> {
    const resolvedKey = this.resolveKey(Stores.SessionStateData, userId);

    if (StorageManager.isLocalStorageAvailable()) {
      const existingDataJSON = localStorage.getItem(resolvedKey);
      const existingData = existingDataJSON ? JSON.parse(existingDataJSON) : {};
      delete existingData[key];
      localStorage.setItem(resolvedKey, JSON.stringify(existingData));
    } else {
      await this.removeValue(resolvedKey, key);
    }
  }

  /**
   * The `authId` of an authorization request is kept per execution, because the session state store is
   * shared by every tab: a single `authId` entry is overwritten by the next tab that starts a
   * sign-in, and the first tab then posts the other tab's `authId` with its own assertion. A
   * magic link opened in a new tab carries only the execution, and finds its `authId` here.
   */
  public async getFlowAuthId(executionId: string): Promise<string | undefined> {
    return (await this.flowStorage().getSessionStateDataParameter(StorageManager.flowAuthIdKey(executionId))) as
      | string
      | undefined;
  }

  public async setFlowAuthId(executionId: string, authId: string): Promise<void> {
    await this.flowStorage().setSessionStateDataParameter(StorageManager.flowAuthIdKey(executionId), authId);
  }

  public async removeFlowAuthId(executionId: string): Promise<void> {
    await this.flowStorage().removeSessionStateDataParameter(StorageManager.flowAuthIdKey(executionId));
  }

  /**
   * The challenge token of a flow's latest step, kept per execution so that the page the flow returns to finds
   * its own, whatever other flows of the same store did meanwhile.
   */
  public async getFlowChallengeToken(executionId: string): Promise<string | undefined> {
    const token: TemporaryStoreValue = await this.flowStorage().getTemporaryDataParameter(
      StorageManager.flowChallengeTokenKey,
      StorageManager.flowChallengeTokenEntry(executionId),
    );

    return typeof token === 'string' && token ? token : undefined;
  }

  /**
   * @param challengeToken - The token of the flow's latest step. A step without one, or the end of the flow, drops
   *   the token of the step before.
   */
  public async setFlowChallengeToken(executionId: string, challengeToken?: string | null): Promise<void> {
    const entry: string = StorageManager.flowChallengeTokenEntry(executionId);

    if (challengeToken) {
      await this.flowStorage().setTemporaryDataParameter(StorageManager.flowChallengeTokenKey, challengeToken, entry);
    } else {
      await this.flowStorage().removeTemporaryData(entry);
    }
  }

  private static readonly flowChallengeTokenKey: string = 'challengeToken';

  private static flowChallengeTokenEntry(executionId: string): string {
    return `challenge-${executionId}`;
  }

  private flowStorage(): StorageManager<T> {
    return this.flowScope === this.id ? this : new StorageManager<T>(this.flowScope, this.store, this.vendor);
  }

  private static flowAuthIdKey(executionId: string): string {
    return `authId-${executionId}`;
  }

  /**
   * The SSO sessions a flow's steps returned, held in the temporary store until its callback posts them. Each
   * flow has an entry of its own, so flows of other tabs or other users never share one.
   */
  public async getFlowSessions(flowKey: string): Promise<HeldFlowSession[]> {
    const held: TemporaryStoreValue = await this.getTemporaryDataParameter(
      StorageManager.flowSessionsKey,
      StorageManager.flowSessionsEntry(flowKey),
    );

    return typeof held === 'string' ? (JSON.parse(held) as HeldFlowSession[]) : [];
  }

  public async setFlowSessions(flowKey: string, sessions: HeldFlowSession[]): Promise<void> {
    await this.setTemporaryDataParameter(
      StorageManager.flowSessionsKey,
      JSON.stringify(sessions),
      StorageManager.flowSessionsEntry(flowKey),
    );
  }

  public async removeFlowSessions(flowKey: string): Promise<void> {
    await this.removeTemporaryData(StorageManager.flowSessionsEntry(flowKey));
  }

  private static readonly flowSessionsKey: string = 'flowSessions';

  private static flowSessionsEntry(flowKey: string): string {
    return `flow-${flowKey}`;
  }

  public async removeSessionDataParameter(key: keyof SessionData, userId?: string): Promise<void> {
    await this.removeValue(this.resolveKey(Stores.SessionData, userId), key);
  }
}

export default StorageManager;
