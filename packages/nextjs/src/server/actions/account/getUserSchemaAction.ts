// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import {AttributeSchema, SelfFlows, UsersMeMetaResponse} from '@thunderid/node';
import getClient from '../../getClient';

/**
 * Server action to get the user attribute schema from `/users/me/meta`.
 * Used to render profile fields dynamically (labels, required/regex validation)
 * instead of falling back to raw, unlabeled attribute keys. The same response names the self-service
 * flows (`selfFlows`) the account components start.
 */
const getUserSchemaAction = async (
  sessionId: string,
): Promise<{
  data: {selfFlows: SelfFlows | null; userSchema: Record<string, AttributeSchema> | null};
  error: string | null;
  success: boolean;
}> => {
  try {
    const client = getClient();
    const meta: UsersMeMetaResponse | null = await client.getUserMeta(sessionId);
    return {data: {selfFlows: meta?.flows ?? null, userSchema: meta?.schema ?? null}, error: null, success: true};
  } catch {
    return {
      data: {selfFlows: null, userSchema: null},
      error: 'Failed to get user schema',
      success: false,
    };
  }
};

export default getUserSchemaAction;
