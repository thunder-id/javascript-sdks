// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {type ManagedSessionListResponse, getMeSessions} from '@thunderid/node';
import {createError, defineEventHandler, getQuery} from 'h3';
import type {H3Event} from 'h3';
import handleMeRequest, {toCount} from '../../../../utils/meRoute';

/**
 * Lists a page of the signed-in user's sessions. Only `limit` and `offset` are taken from the query.
 */
export default defineEventHandler(async (event: H3Event): Promise<ManagedSessionListResponse> => {
  const query: Record<string, unknown> = getQuery(event);
  const limit: number | undefined = toCount(query.limit);
  const offset: number | undefined = toCount(query.offset);

  if (Number.isNaN(limit) || Number.isNaN(offset)) {
    throw createError({statusCode: 400, statusMessage: 'Invalid query.'});
  }

  return handleMeRequest(event, 'usersMeSessions', (config) => getMeSessions({...config, limit, offset}));
});
