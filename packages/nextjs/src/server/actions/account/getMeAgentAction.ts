// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {Agent, getMeAgent} from '@thunderid/node';
import runMeRequest, {MeActionResult, isResourceId} from './runMeRequest';

/**
 * Reads one of the signed-in user's agents with the session's access token, which stays on the server. Only the agent's identifier is taken from the
 * caller, and the server answers only for an agent the user owns.
 */
const getMeAgentAction = async (agentId: string): Promise<MeActionResult<Agent>> => {
  if (!isResourceId(agentId)) {
    return {statusCode: 400, success: false};
  }

  return runMeRequest('usersMeAgents', (config) => getMeAgent({...config, agentId}));
};

export default getMeAgentAction;
