// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {type Agent, getMeAgent} from '@thunderid/node';
import {defineEventHandler} from 'h3';
import type {H3Event} from 'h3';
import handleMeRequest, {requireRouteId} from '../../../../utils/meRoute';

/**
 * GET /api/auth/user/agents/:id
 *
 * Reads one of the signed-in user's agents. The server answers only for an agent the user owns.
 */
export default defineEventHandler(async (event: H3Event): Promise<Agent> => {
  const agentId: string = requireRouteId(event);

  return handleMeRequest(event, 'usersMeAgents', (config) => getMeAgent({...config, agentId}));
});
