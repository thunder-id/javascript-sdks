// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {suspendMeAgent} from '@thunderid/node';
import runMeRequest, {MeActionResult, isResourceId} from './runMeRequest';

/**
 * Places the owner's suspension on one of the signed-in user's agents with the session's access token, which stays on the server. Only the agent's identifier is taken from the
 * caller, and the server answers only for an agent the user owns.
 */
const suspendMeAgentAction = async (agentId: string): Promise<MeActionResult<void>> => {
  if (!isResourceId(agentId)) {
    return {statusCode: 400, success: false};
  }

  return runMeRequest('usersMeAgents', (config) => suspendMeAgent({...config, agentId}));
};

export default suspendMeAgentAction;
