// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {type ManagedSessionRevocationResponse, revokeMeSession} from '@thunderid/node';
import {defineEventHandler} from 'h3';
import type {H3Event} from 'h3';
import handleMeRequest, {requireRouteId} from '../../../../utils/meRoute';

/**
 * Revokes one of the signed-in user's sessions. Only the session's identifier is taken from the route, and the server
 * revokes only a session of the token's user.
 */
export default defineEventHandler(async (event: H3Event): Promise<ManagedSessionRevocationResponse> => {
  const sessionId: string = requireRouteId(event);

  return handleMeRequest(event, 'usersMeSessions', (config) => revokeMeSession({...config, sessionId}));
});
