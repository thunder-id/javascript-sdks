// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {ManagedSessionRevocationResponse, revokeMeSessions} from '@thunderid/node';
import runMeRequest, {MeActionResult} from './runMeRequest';

/**
 * Revokes every session of the signed-in user but the one their access token came from, which stays on the server.
 * It takes nothing from the caller.
 */
const revokeOtherMeSessionsAction = async (): Promise<MeActionResult<ManagedSessionRevocationResponse>> =>
  runMeRequest('usersMeSessions', (config) => revokeMeSessions({...config, excludeCurrent: true}));

export default revokeOtherMeSessionsAction;
