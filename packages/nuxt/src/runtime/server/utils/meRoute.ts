// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {createError, getRouterParam} from 'h3';
import type {H3Event} from 'h3';
import {verifyAndRehydrateSession} from './serverSession';
import ThunderIDNuxtClient from '../ThunderIDNuxtClient';
import {useRuntimeConfig} from '#imports';

/**
 * Where a signed-in user's own request goes, with the session's access token.
 */
export interface MeRequestConfig {
  baseUrl: string | undefined;
  headers: Record<string, string>;
  redirect: 'manual';
  url: string | undefined;
}

/**
 * The identifier in the route, such as an agent's or a session's, refused with `400` when absent.
 *
 * @param event - The request.
 * @returns The identifier.
 */
export const requireRouteId = (event: H3Event): string => {
  const id: string | undefined = getRouterParam(event, 'id', {decode: true});

  if (!id?.trim()) {
    throw createError({statusCode: 400, statusMessage: 'Invalid identifier.'});
  }

  return id;
};

/**
 * A page size or offset from the query: `undefined` when absent, `NaN` when it isn't a whole number of zero or more.
 *
 * @param value - The query value.
 * @returns The count.
 */
export const toCount = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  const parsed = Number(value);

  return Number.isInteger(parsed) && parsed >= 0 ? parsed : Number.NaN;
};

/**
 * Runs one `/users/me` request, such as one for the user's personal agents or sessions, for the session's user, with
 * the server-held session. The access token never reaches the browser. `401` means an invalid session; a server
 * rejection keeps its status, without its reply.
 *
 * @param event - The request.
 * @param endpoint - The collection the request goes to, resolved from the server's configuration.
 * @param request - Performs the request with the session's token and the configured endpoint.
 * @returns The result of the request.
 */
const handleMeRequest = async <T>(
  event: H3Event,
  endpoint: 'usersMeAgents' | 'usersMeSessions',
  request: (config: MeRequestConfig) => Promise<T>,
): Promise<T> => {
  const config: ReturnType<typeof useRuntimeConfig> = useRuntimeConfig();
  const session: Awaited<ReturnType<typeof verifyAndRehydrateSession>> = await verifyAndRehydrateSession(
    event,
    config.thunderid?.sessionSecret,
  );

  if (!session) {
    throw createError({statusCode: 401, statusMessage: 'Unauthorized: Invalid or expired session.'});
  }

  try {
    return await request(await ThunderIDNuxtClient.getInstance().getMeRequestConfig(session.sessionId, endpoint));
  } catch (error) {
    const {code, statusCode} = (error as {code?: string; statusCode?: number} | null) ?? {};

    throw createError({
      data: code ? {code} : undefined,
      statusCode: statusCode && statusCode >= 400 ? statusCode : 502,
      statusMessage: 'The request failed.',
    });
  }
};

export default handleMeRequest;
