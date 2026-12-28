// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ThunderIDAPIError, resolveResourceEndpoint} from '@thunderid/node';
import {ThunderIDNextConfig} from '../../../models/config';
import getClient from '../../getClient';
import getAccessToken from '../getAccessToken';

/**
 * What a signed-in user's own server action returns, such as one for their personal agents or their sessions. A
 * failure carries the status and code of the refusal, and the server's own error code, never the server's message, so
 * it crosses the server action boundary as plain data.
 */
export type MeActionResult<T> =
  | {data: T; success: true}
  | {code?: string; serverCode?: string; statusCode?: number; success: false};

/**
 * Where a signed-in user's own request goes, with the session's access token, which never leaves the server.
 */
export interface MeRequestConfig {
  baseUrl: string | undefined;
  headers: Record<string, string>;
  redirect: 'manual';
  url: string | undefined;
}

/**
 * Runs one `/users/me` request for the signed-in user of the request's session. Shared by the server actions for the
 * user's personal agents, passkeys and sessions, which take only typed values from the browser and build the request here.
 *
 * @param endpoint - The collection the request goes to, resolved from the server's configuration.
 * @param request - Performs the request with the session's token and the configured endpoint.
 * @returns The result, or the refusal without the server's message.
 */
const runMeRequest = async <T>(
  endpoint: 'usersMeAgents' | 'usersMePasskeys' | 'usersMeSessions',
  request: (config: MeRequestConfig) => Promise<T>,
): Promise<MeActionResult<T>> => {
  const accessToken: string | undefined = await getAccessToken();

  if (!accessToken) {
    return {statusCode: 401, success: false};
  }

  try {
    const client = getClient();

    if (!client.isInitialized) {
      await client.initialize({} as ThunderIDNextConfig);
    }

    const config: ThunderIDNextConfig = await client.getConfiguration();
    const data: T = await request({
      baseUrl: config.baseUrl,
      headers: {Authorization: `Bearer ${accessToken}`},
      redirect: 'manual',
      url: resolveResourceEndpoint(endpoint, config),
    });

    return {data, success: true};
  } catch (error) {
    if (error instanceof ThunderIDAPIError) {
      return {code: error.code, serverCode: error.serverError?.code, statusCode: error.statusCode, success: false};
    }

    return {success: false};
  }
};

/**
 * Whether a value from the browser is an identifier, such as an agent's or a session's, the actions can send on.
 */
export const isResourceId = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/**
 * A page size or offset from the browser, or `undefined` when it isn't a whole number of zero or more.
 */
export const toCount = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;

export default runMeRequest;
