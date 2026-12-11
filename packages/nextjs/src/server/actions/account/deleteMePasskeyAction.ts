// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {deleteMePasskey} from '@thunderid/node';
import runMeRequest, {MeActionResult, isResourceId} from './runMeRequest';

/**
 * Removes one of the signed-in user's passkeys with the session's access token, which stays on the server. Only the
 * passkey's identifier is taken from the caller, and the server removes only a passkey of the token's user.
 */
const deleteMePasskeyAction = async (passkeyId: string): Promise<MeActionResult<void>> => {
  if (!isResourceId(passkeyId)) {
    return {statusCode: 400, success: false};
  }

  return runMeRequest('usersMePasskeys', (config) => deleteMePasskey({...config, passkeyId}));
};

export default deleteMePasskeyAction;
