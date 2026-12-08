// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  createHttpClientFetcher,
  ManagedSessionRevocationResponse,
  revokeMeSession as baseRevokeMeSession,
  RevokeMeSessionConfig as BaseRevokeMeSessionConfig,
} from '@thunderid/browser';

export interface RevokeMeSessionConfig extends Omit<BaseRevokeMeSessionConfig, 'fetcher'> {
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
 * Revokes one of the signed-in user's sessions, signing it out, with the signed-in user's access token attached by
 * the SDK's HTTP client.
 *
 * @example
 * ```typescript
 * await revokeMeSession({baseUrl: 'https://localhost:8090', sessionId: 'session-id'});
 * ```
 */
const revokeMeSession = async ({
  fetcher,
  instanceId = 0,
  ...requestConfig
}: RevokeMeSessionConfig): Promise<ManagedSessionRevocationResponse> =>
  baseRevokeMeSession({
    ...requestConfig,
    fetcher: fetcher ?? createHttpClientFetcher(instanceId),
  });

export default revokeMeSession;
