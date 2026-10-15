// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ManagementRequestConfig} from '../../models/api';
import {ManagedSessionRevocationResponse} from '../../models/managed-session';
import requestManagementResource from '../../utils/requestManagementResource';

/**
 * Configuration for the revokeMeSession request.
 */
export interface RevokeMeSessionConfig extends ManagementRequestConfig {
  /**
   * Identifier of the signed-in user's session to revoke.
   */
  sessionId: string;
}

/**
 * Revokes one of the signed-in user's sessions, signing it out. A session the user doesn't have, or no longer has,
 * is left as it is and revokes nothing.
 *
 * @param config - Request configuration object.
 * @returns A promise that resolves with the session revoked, or with none.
 *
 * @example
 * ```typescript
 * await revokeMeSession({baseUrl: 'https://localhost:8090', sessionId: 'session-id'});
 * ```
 */
const revokeMeSession = async ({
  sessionId,
  ...config
}: RevokeMeSessionConfig): Promise<ManagedSessionRevocationResponse> =>
  (await requestManagementResource<ManagedSessionRevocationResponse | undefined>(config, {
    collection: 'users/me/sessions',
    failureMessage: 'Failed to revoke your session',
    id: sessionId,
    method: 'DELETE',
    operation: 'revokeMeSession',
    returnsBody: true,
  })) ?? {sessions: []};

export default revokeMeSession;
