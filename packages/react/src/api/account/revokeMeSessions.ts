// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  createHttpClientFetcher,
  ManagedSessionRevocationResponse,
  revokeMeSessions as baseRevokeMeSessions,
  RevokeMeSessionsConfig as BaseRevokeMeSessionsConfig,
} from '@thunderid/browser';

export interface RevokeMeSessionsConfig extends Omit<BaseRevokeMeSessionsConfig, 'fetcher'> {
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
 * Revokes the signed-in user's sessions, signing them out, with the signed-in user's access token attached by the
 * SDK's HTTP client. Pass `excludeCurrent` to keep the session that issued the access token.
 *
 * @example
 * ```typescript
 * await revokeMeSessions({baseUrl: 'https://localhost:8090', excludeCurrent: true});
 * ```
 */
const revokeMeSessions = async ({
  fetcher,
  instanceId = 0,
  ...requestConfig
}: RevokeMeSessionsConfig): Promise<ManagedSessionRevocationResponse> =>
  baseRevokeMeSessions({
    ...requestConfig,
    fetcher: fetcher ?? createHttpClientFetcher(instanceId),
  });

export default revokeMeSessions;
