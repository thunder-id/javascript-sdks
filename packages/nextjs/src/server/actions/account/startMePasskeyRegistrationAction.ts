// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {PasskeyRegistrationStartResponse, startMePasskeyRegistration} from '@thunderid/node';
import runMeRequest, {MeActionResult} from './runMeRequest';

/**
 * A relying party ID from the browser: a host name, such as `example.com` or `localhost`.
 */
const isRelyingPartyId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/i.test(value);

/**
 * Starts adding a passkey for the signed-in user, with the session's access token, which stays on the server. Only
 * the relying party ID is taken from the caller; the server accepts it only if it matches one of the application's
 * passkey origins.
 */
const startMePasskeyRegistrationAction = async (
  relyingPartyId: string,
): Promise<MeActionResult<PasskeyRegistrationStartResponse>> => {
  if (!isRelyingPartyId(relyingPartyId)) {
    return {statusCode: 400, success: false};
  }

  return runMeRequest('usersMePasskeys', (config) => startMePasskeyRegistration({...config, relyingPartyId}));
};

export default startMePasskeyRegistrationAction;
