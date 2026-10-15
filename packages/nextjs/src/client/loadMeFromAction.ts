// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ThunderIDAPIError} from '@thunderid/node';
import type {MeActionResult} from '../server/actions/account/runMeRequest';

/**
 * Waits for a signed-in user's own server action and returns its data, or raises its refusal as a
 * {@link ThunderIDAPIError} carrying the server's status and the SDK's error code. The Nuxt SDK raises the same error
 * from its server routes, so a refusal reads the same in both.
 *
 * @param action - The pending server action.
 * @returns The action's data.
 */
const loadMeFromAction = async <T>(action: Promise<MeActionResult<T>>): Promise<T> => {
  const result: MeActionResult<T> = await action;

  if (!result.success) {
    throw new ThunderIDAPIError(
      'Self-service request failed',
      result.code ?? 'Me-ResponseError-001',
      'nextjs',
      result.statusCode,
    );
  }

  return result.data;
};

export default loadMeFromAction;
