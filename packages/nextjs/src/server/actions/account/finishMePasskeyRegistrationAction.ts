// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {Passkey, PasskeyRegistrationCredential, finishMePasskeyRegistration} from '@thunderid/node';
import runMeRequest, {MeActionResult, isResourceId} from './runMeRequest';

/**
 * What the browser sends to save a passkey its device created.
 */
export interface FinishMePasskeyRegistrationInput {
  credential: PasskeyRegistrationCredential;
  name?: string;
  sessionToken: string;
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

/**
 * A credential as the browser encodes it after the WebAuthn ceremony: the fields the server reads, plus the optional
 * ones the browser may add.
 */
type BrowserCredential = PasskeyRegistrationCredential & {
  authenticatorAttachment?: unknown;
  rawId?: unknown;
  response: PasskeyRegistrationCredential['response'] & {transports?: unknown};
};

/**
 * Whether a value from the browser has the shape of a passkey the device created.
 */
const isCredential = (value: unknown): value is PasskeyRegistrationCredential => {
  const credential = value as PasskeyRegistrationCredential | null | undefined;

  return (
    isText(credential?.id) &&
    isText(credential?.type) &&
    isText(credential?.response?.attestationObject) &&
    isText(credential?.response?.clientDataJSON)
  );
};

/**
 * Saves the passkey the device created, under the name the user gave it, with the session's access token, which
 * stays on the server. Only the credential's WebAuthn fields, the registration's session token and the name are taken
 * from the caller and sent on.
 */
const finishMePasskeyRegistrationAction = async (
  input: FinishMePasskeyRegistrationInput,
): Promise<MeActionResult<Passkey>> => {
  if (!isCredential(input?.credential) || !isResourceId(input?.sessionToken)) {
    return {statusCode: 400, success: false};
  }

  if (input.name !== undefined && typeof input.name !== 'string') {
    return {statusCode: 400, success: false};
  }

  const credential = input.credential as BrowserCredential;
  // An empty name means the user skipped naming the passkey, so none is sent.
  const name: string | undefined = input.name?.trim().length ? input.name.trim() : undefined;
  const transports: string[] | undefined = Array.isArray(credential.response.transports)
    ? credential.response.transports.filter(isText)
    : undefined;

  // Rebuilt field by field, so nothing else the caller sent reaches the server.
  const sanitized: BrowserCredential = {
    id: credential.id,
    ...(isText(credential.rawId) ? {rawId: credential.rawId} : {}),
    response: {
      attestationObject: credential.response.attestationObject,
      clientDataJSON: credential.response.clientDataJSON,
      ...(transports ? {transports} : {}),
    },
    type: credential.type,
    ...(isText(credential.authenticatorAttachment)
      ? {authenticatorAttachment: credential.authenticatorAttachment}
      : {}),
  };

  return runMeRequest('usersMePasskeys', (config) =>
    finishMePasskeyRegistration({...config, credential: sanitized, name, sessionToken: input.sessionToken}),
  );
};

export default finishMePasskeyRegistrationAction;
