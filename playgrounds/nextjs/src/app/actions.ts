// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use server';

import type {AccessibleOrganizationUnitList, ManagedSessionListResponse, PasskeyListResponse} from '@thunderid/browser';
import {thunderid} from '@thunderid/nextjs/server';
import {ConfigSummary, getConfigSummary} from '../lib/serverConfig';
import {loadServerSession, ServerSession} from '../lib/serverSession';

export interface HealthResult {
  detail: string;
  state: 'up' | 'down';
  url: string;
}

/**
 * Probes the ThunderID liveness endpoint from the Next.js server. This is a plain fetch, not an SDK
 * call; it runs on the server because that is where @thunderid/nextjs talks to ThunderID.
 */
export const probeServer = async (): Promise<HealthResult> => {
  const url = `${getConfigSummary().baseUrl}/health/liveness`;

  try {
    const response: Response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(5000)});

    return {detail: response.ok ? 'healthy' : `HTTP ${response.status}`, state: response.ok ? 'up' : 'down', url};
  } catch (error) {
    const cause: unknown = (error as {cause?: unknown})?.cause;
    const reason: string = cause instanceof Error ? cause.message : error instanceof Error ? error.message : '';

    return {detail: `unreachable: ${reason || 'fetch failed'}`, state: 'down', url};
  }
};

export const readConfig = async (): Promise<ConfigSummary> => Promise.resolve(getConfigSummary());

/**
 * A server action that reads the session through `thunderid()`. Returning the access token to the
 * browser defeats the HttpOnly cookie; the playground does it on purpose so the Tokens page can
 * decode it. Do not copy this into an application.
 */
export const readServerSession = async (): Promise<ServerSession> => loadServerSession();

/**
 * Lists the signed-in user's organization units through the public `thunderid()` server API, so the
 * access token stays on the server.
 */
export const readOrganizationUnits = async (): Promise<AccessibleOrganizationUnitList> =>
  (await thunderid()).getAccessibleOrganizationUnits({limit: 5});

/**
 * Lists a page of the signed-in user's sessions from `/users/me/sessions` with the server-held access token, the
 * request `<ActiveSessions />` makes through its own server action, so the token stays on the server.
 */
export const readSessions = async (): Promise<ManagedSessionListResponse> => {
  const client = await thunderid();
  const sessionId: string | undefined = await client.getSessionId();

  if (!sessionId) {
    throw new Error('Not signed in');
  }

  const response: Response = await fetch(`${getConfigSummary().baseUrl}/users/me/sessions?limit=5`, {
    cache: 'no-store',
    headers: {Accept: 'application/json', Authorization: `Bearer ${await client.getAccessToken(sessionId)}`},
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return (await response.json()) as ManagedSessionListResponse;
};

/**
 * Lists the signed-in user's passkeys from `/users/me/passkeys` with the server-held access token, the request
 * `<Passkeys />` makes through its own server action, so the token stays on the server.
 */
export const readPasskeys = async (): Promise<PasskeyListResponse> => {
  const client = await thunderid();
  const sessionId: string | undefined = await client.getSessionId();

  if (!sessionId) {
    throw new Error('Not signed in');
  }

  // The request carries the access token, so it never follows a redirect.
  const response: Response = await fetch(`${getConfigSummary().baseUrl}/users/me/passkeys`, {
    cache: 'no-store',
    headers: {Accept: 'application/json', Authorization: `Bearer ${await client.getAccessToken(sessionId)}`},
    redirect: 'error',
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  return (await response.json()) as PasskeyListResponse;
};
