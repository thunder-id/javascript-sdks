// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  createHttpClientFetcher,
  ManagedSessionListResponse,
  getMeSessions as baseGetMeSessions,
  GetMeSessionsConfig as BaseGetMeSessionsConfig,
} from '@thunderid/browser';

export interface GetMeSessionsConfig extends Omit<BaseGetMeSessionsConfig, 'fetcher'> {
  /**
   * Optional custom fetcher function. If not provided, the ThunderID SPA client's httpClient is used, which
   * attaches the signed-in user's access token.
   */
  fetcher?: (url: string, config: RequestInit) => Promise<Response>;
  /**
   * Optional instance ID for multi-instance support. Defaults to 0.
   */
  instanceId?: number;
}

/**
 * Retrieves a page of the signed-in user's live sessions, with the signed-in user's access token attached by the
 * SDK's HTTP client. The session that issued the access token has `isCurrent` set.
 *
 * @example
 * ```typescript
 * const {sessions, totalResults} = await getMeSessions({baseUrl: 'https://localhost:8090', limit: 10});
 * ```
 */
const getMeSessions = async ({
  fetcher,
  instanceId = 0,
  ...requestConfig
}: GetMeSessionsConfig): Promise<ManagedSessionListResponse> =>
  baseGetMeSessions({
    ...requestConfig,
    fetcher: fetcher ?? createHttpClientFetcher(instanceId),
  });

export default getMeSessions;
