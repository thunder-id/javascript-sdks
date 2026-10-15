// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {suspendMeAgent} from '@thunderid/node';
import {defineEventHandler} from 'h3';
import type {H3Event} from 'h3';
import handleMeRequest, {requireRouteId} from '../../../../utils/meRoute';

/**
 * POST /api/auth/user/agents/:id/suspend
 *
 * Places the owner's suspension on one of the signed-in user's agents.
 * The server answers only for an agent the user owns. Responds with no content.
 */
export default defineEventHandler(async (event: H3Event): Promise<void> => {
  const agentId: string = requireRouteId(event);

  await handleMeRequest(event, 'usersMeAgents', (config) => suspendMeAgent({...config, agentId}));
});
