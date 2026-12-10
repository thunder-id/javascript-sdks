// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ThunderIDRuntimeError} from '@thunderid/javascript';

/**
 * Maps an error thrown while the device creates a passkey to the `ThunderIDRuntimeError` the SDK raises for it.
 * A cancelled or timed-out prompt (`NotAllowedError`) and an authenticator that already holds the passkey
 * (`InvalidStateError`) get their own codes, so a component can show the person a message they can act on.
 *
 * @param error - The error the WebAuthn registration ceremony failed with.
 * @returns The error to throw in its place. A `ThunderIDRuntimeError` is returned unchanged.
 */
const toPasskeyRegistrationError = (error: unknown): ThunderIDRuntimeError => {
  if (error instanceof ThunderIDRuntimeError) {
    return error;
  }

  if (error instanceof Error) {
    if (error.name === 'NotAllowedError') {
      return new ThunderIDRuntimeError(
        'Passkey registration was cancelled or timed out. Please try again.',
        'browser-webauthn-user-cancelled',
        'browser',
        'The user cancelled the WebAuthn registration request or the request timed out.',
      );
    }

    if (error.name === 'InvalidStateError') {
      return new ThunderIDRuntimeError(
        'This device already has a passkey for this account.',
        'browser-webauthn-already-registered',
        'browser',
        'The authenticator already holds one of the credentials in excludeCredentials.',
      );
    }

    return new ThunderIDRuntimeError(
      'Passkey registration failed. Please try again.',
      'browser-webauthn-registration-error',
      'browser',
      `WebAuthn registration failed with error: ${error.name}: ${error.message}`,
    );
  }

  return new ThunderIDRuntimeError(
    'Passkey registration failed due to an unexpected error.',
    'browser-webauthn-unexpected-error',
    'browser',
    'An unexpected error occurred during WebAuthn registration.',
  );
};

export default toPasskeyRegistrationError;
