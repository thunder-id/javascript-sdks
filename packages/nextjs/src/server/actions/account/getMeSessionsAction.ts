// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {ManagedSessionListResponse, getMeSessions} from '@thunderid/node';
import runMeRequest, {MeActionResult, toCount} from './runMeRequest';

/**
 * Lists a page of the signed-in user's sessions (`/users/me/sessions`) with the session's access token, which stays on
 * the server. Only `limit` and `offset` are taken from the caller.
 */
const getMeSessionsAction = async (
  page?: {limit?: number; offset?: number} | null,
): Promise<MeActionResult<ManagedSessionListResponse>> =>
  runMeRequest('usersMeSessions', (config) =>
    getMeSessions({...config, limit: toCount(page?.limit), offset: toCount(page?.offset)}),
  );

export default getMeSessionsAction;
