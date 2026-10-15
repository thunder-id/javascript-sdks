// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {type ManagedSessionRevocationResponse, revokeMeSessions} from '@thunderid/node';
import {defineEventHandler} from 'h3';
import type {H3Event} from 'h3';
import handleMeRequest from '../../../../utils/meRoute';

/**
 * Revokes every session of the signed-in user but the one their access token came from. It takes nothing from the
 * request.
 */
export default defineEventHandler(
  async (event: H3Event): Promise<ManagedSessionRevocationResponse> =>
    handleMeRequest(event, 'usersMeSessions', (config) => revokeMeSessions({...config, excludeCurrent: true})),
);
