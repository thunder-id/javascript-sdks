// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

// Add Ponyfills for Fetch API
import fetch, {Headers, Request, Response} from 'cross-fetch';

if (!globalThis.fetch) {
  globalThis.fetch = fetch;
  globalThis.Headers = Headers;
  globalThis.Request = Request;
  globalThis.Response = Response;
}

/**
 * Entry point for all public APIs of the @thunderid/node SDK.
 */

// Client
export {default as ThunderIDNodeClient} from './ThunderIDNodeClient';

// Constants
export {default as CookieConfig} from './constants/CookieConfig';

// Models
export type {ThunderIDNodeConfig, SessionCookieConfig} from './models/config';
export type {default as AuthURLCallback} from './models/AuthURLCallback';
export type {
  ManagementCallOptions,
  ManagementGroupMemberInput,
  ManagementListOptions,
  ManagementRequestConfigResolver,
  ManagementResourceKey,
  ThunderIDNodeManagementClient,
} from './models/management';

export type {
  AccessAction,
  AccessActionSearchRequest,
  AccessActionSearchResponse,
  AccessEvaluationRequest,
  AccessEvaluationRequestConfig,
  AccessEvaluationResponse,
  AccessEvaluationsRequest,
  AccessResource,
  AccessSubject,
  AuthZENConfiguration,
} from './models/access-evaluation';

// Access evaluation (AuthZEN). Server-side only: authorized by the server-level Direct-Auth-Secret.
export {default as evaluateAccess} from './api/access/evaluateAccess';
export {default as evaluateAccesses} from './api/access/evaluateAccesses';
export {default as searchActions} from './api/access/searchActions';

// Stores
export {default as MemoryCacheStore} from './stores/MemoryCacheStore';
export {default as CategorizedStorage, getSessionStorage, isStorage} from './stores/CategorizedStorage';
export type {CategorizedStorageOptions} from './stores/CategorizedStorage';
export {default as createRedisStorage} from './stores/createRedisStorage';
export type {RedisLikeClient, RedisStorageOptions} from './stores/createRedisStorage';

// Utils
export {default as CookieChunking} from './utils/CookieChunking';
export {default as NodeCryptoUtils} from './utils/NodeCryptoUtils';
export {default as SessionUtils} from './utils/SessionUtils';
export {default as SessionIndex} from './utils/SessionIndex';
export {default as LoggedOutSessions, InMemoryLogoutRecordStore, toLogoutRecordStore} from './utils/LoggedOutSessions';
export type {LogoutRecordStore, PresentedSession} from './utils/LoggedOutSessions';
export type {IndexedSessions, SessionBinding} from './utils/SessionIndex';
export {default as generateSessionId} from './utils/generateSessionId';
export {default as createManagementClient} from './utils/createManagementClient';
export {
  MANAGEMENT_COLLECTIONS,
  MANAGEMENT_COLLECTION_KEYS,
  getManagementCollectionUrls,
  matchAdminInitiatedFlowStart,
  matchManagementUrl,
  type ManagementCollectionKey,
} from './utils/managementCollections';
export {default as getSessionCookieOptions} from './utils/getSessionCookieOptions';
export {default as SessionCookie, SessionCookieError} from './utils/SessionCookie';
export type {SessionCookieClaims, SessionCookieErrorCode} from './utils/SessionCookie';
export {default as ServerSessionCookie} from './utils/ServerSessionCookie';
export type {ServerSessionOptions} from './utils/ServerSessionCookie';
export {default as resolveSessionSecret, SESSION_SECRET_ENV} from './utils/resolveSessionSecret';
export {
  default as resolveSessionCookieSameSite,
  SESSION_COOKIE_SAME_SITE_ENV,
} from './utils/resolveSessionCookieSameSite';
export type {SessionCookieSameSite} from './utils/resolveSessionCookieSameSite';

// BFF contract
export * from './bff';
export {default as parseUpdateMeAgentRequest} from './utils/parseUpdateMeAgentRequest';

// Re-export everything from the JavaScript SDK
export * from '@thunderid/javascript';
