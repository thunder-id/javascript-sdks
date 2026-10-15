// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {ManagedSessionRevocationResponse, revokeMeSession} from '@thunderid/node';
import runMeRequest, {MeActionResult, isResourceId} from './runMeRequest';

/**
 * Revokes one of the signed-in user's sessions with the session's access token, which stays on the server. Only the
 * session's identifier is taken from the caller, and the server revokes only a session of the token's user.
 */
const revokeMeSessionAction = async (sessionId: string): Promise<MeActionResult<ManagedSessionRevocationResponse>> => {
  if (!isResourceId(sessionId)) {
    return {statusCode: 400, success: false};
  }

  return runMeRequest('usersMeSessions', (config) => revokeMeSession({...config, sessionId}));
};

export default revokeMeSessionAction;
