// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ManagementRequestConfig} from '../../models/api';
import {ManagedSessionRevocationResponse} from '../../models/managed-session';
import requestManagementResource from '../../utils/requestManagementResource';

/**
 * Configuration for the revokeMeSessions request.
 */
export interface RevokeMeSessionsConfig extends ManagementRequestConfig {
  /**
   * Keeps the session that issued the access token, so the user stays signed in. The server refuses the request
   * when the access token doesn't identify a session.
   */
  excludeCurrent?: boolean;
}

/**
 * Revokes the signed-in user's sessions, signing them out. Without `excludeCurrent` the session that issued the
 * access token is revoked too, which ends the token this call was made with.
 *
 * @param config - Request configuration object.
 * @returns A promise that resolves with the sessions revoked.
 *
 * @example
 * ```typescript
 * // Revoke every session but the current one.
 * await revokeMeSessions({baseUrl: 'https://localhost:8090', excludeCurrent: true});
 * ```
 */
const revokeMeSessions = async ({
  excludeCurrent,
  ...config
}: RevokeMeSessionsConfig): Promise<ManagedSessionRevocationResponse> =>
  (await requestManagementResource<ManagedSessionRevocationResponse | undefined>(config, {
    collection: 'users/me/sessions',
    failureMessage: 'Failed to revoke your sessions',
    method: 'DELETE',
    operation: 'revokeMeSessions',
    query: {excludeCurrent: excludeCurrent ? 'true' : undefined},
    returnsBody: true,
  })) ?? {sessions: []};

export default revokeMeSessions;
