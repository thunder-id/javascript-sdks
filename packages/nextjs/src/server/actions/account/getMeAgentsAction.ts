// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {AgentListResponse, PERSONAL_AGENT_KIND, getMeAgents} from '@thunderid/node';
import runMeRequest, {MeActionResult, toCount} from './runMeRequest';

/**
 * Lists a page of the signed-in user's personal agents (`/users/me/agents?kind=personal-assistant`) with the
 * session's access token, which stays on the server. Only `limit` and `offset` are taken from the caller.
 */
const getMeAgentsAction = async (
  page?: {limit?: number; offset?: number} | null,
): Promise<MeActionResult<AgentListResponse>> =>
  runMeRequest('usersMeAgents', (config) =>
    getMeAgents({...config, kind: PERSONAL_AGENT_KIND, limit: toCount(page?.limit), offset: toCount(page?.offset)}),
  );

export default getMeAgentsAction;
