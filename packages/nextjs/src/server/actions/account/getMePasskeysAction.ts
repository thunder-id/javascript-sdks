// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {PasskeyListResponse, getMePasskeys} from '@thunderid/node';
import runMeRequest, {MeActionResult} from './runMeRequest';

/**
 * Lists the signed-in user's passkeys (`/users/me/passkeys`) with the session's access token, which stays on the
 * server. Nothing is taken from the caller.
 */
const getMePasskeysAction = async (): Promise<MeActionResult<PasskeyListResponse>> =>
  runMeRequest('usersMePasskeys', (config) => getMePasskeys(config));

export default getMePasskeysAction;
