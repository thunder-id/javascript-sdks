// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  ManagedSessionListResponse,
  ManagedSessionRevocationResponse,
  SessionQueryKeys,
  resolveResourceEndpoint,
  toManagementErrorMessage,
} from '@thunderid/browser';
import {FC, ReactElement, useMemo, useRef, useState} from 'react';
import BaseActiveSessions, {BaseActiveSessionsProps} from './BaseActiveSessions';
import getMeSessions from '../../../api/account/getMeSessions';
import revokeMeSession from '../../../api/account/revokeMeSession';
import revokeMeSessions from '../../../api/account/revokeMeSessions';
import useThunderID from '../../../contexts/ThunderID/useThunderID';
import useResourceMutation, {ResourceMutationResult} from '../../../hooks/management/useResourceMutation';
import useResourceQuery, {ResourceQueryResult} from '../../../hooks/management/useResourceQuery';
import useTranslation from '../../../hooks/useTranslation';

export interface ActiveSessionsProps
  extends Omit<
    BaseActiveSessionsProps,
    | 'error'
    | 'loading'
    | 'onRevoke'
    | 'onRevokeOthers'
    | 'revokingOthers'
    | 'revokingSessionId'
    | 'sessions'
    | 'totalResults'
  > {
  /**
   * Whether to wrap the list in a bordered card. Set to `false` to render it without one.
   * @default true
   */
  cardLayout?: boolean;
  /**
   * The most sessions to list, from 1 to 100. Defaults to the server's page size. Only this first page
   * is listed; sessions beyond it can still be revoked with Revoke all others.
   */
  limit?: number;
}

/**
 * Lists the signed-in user's active sessions with the device, the IP address, when each signed in and was last
 * active, and the applications it reaches. The user can revoke any session but the current one, or all of them at
 * once, after confirming.
 *
 * @example
 * ```tsx
 * <ActiveSessions />
 * ```
 */
const ActiveSessions: FC<ActiveSessionsProps> = ({
  cardLayout = true,
  limit = undefined,
  preferences = undefined,
  ...rest
}: ActiveSessionsProps): ReactElement => {
  const {baseUrl, endpoints, instanceId, preferences: contextPreferences} = useThunderID();
  const resolvedPreferences = useMemo(
    () => ({...contextPreferences, ...preferences, user: {...contextPreferences?.user, ...preferences?.user}}),
    [contextPreferences, preferences],
  );
  const {t} = useTranslation(resolvedPreferences?.i18n);
  const url: string | undefined = resolveResourceEndpoint('usersMeSessions', {endpoints});
  // The session whose revoke is running; `null` while revoking every other one, `undefined` for none.
  const [revokingSessionId, setRevokingSessionId] = useState<string | null | undefined>(undefined);
  // Revokes in call order, the running one first. Read live; state lags a render.
  const revokeQueue = useRef<(string | null)[]>([]);

  // These are the user's own requests, so they go through the SDK's transport for this instance, like the other
  // `users/me` operations, and never the management `http.fetcher`.
  const list: ResourceQueryResult<ManagedSessionListResponse> = useResourceQuery(
    [SessionQueryKeys.ME_SESSIONS, {limit}],
    () => getMeSessions({baseUrl, instanceId, limit, url}),
  );
  const revoke: ResourceMutationResult<ManagedSessionRevocationResponse, string | null> = useResourceMutation(
    (sessionId: string | null) =>
      sessionId
        ? revokeMeSession({baseUrl, instanceId, sessionId, url})
        : revokeMeSessions({baseUrl, excludeCurrent: true, instanceId, url}),
    () => [[SessionQueryKeys.ME_SESSIONS]],
  );

  // Runs revokes one at a time in call order, skipping a repeat of one that is running or waiting.
  const run = async (sessionId: string | null): Promise<void> => {
    if (revokeQueue.current.includes(sessionId)) {
      return;
    }
    revokeQueue.current.push(sessionId);
    // The running loop below takes it in turn.
    if (revokeQueue.current.length > 1) {
      return;
    }
    while (revokeQueue.current.length > 0) {
      const next: string | null = revokeQueue.current[0];
      setRevokingSessionId(next);
      await revoke.mutate(next);
      revokeQueue.current.shift();
    }
    setRevokingSessionId(undefined);
  };

  return (
    <BaseActiveSessions
      {...rest}
      cardLayout={cardLayout}
      error={
        toManagementErrorMessage(t, revoke.error, 'user.sessions.revoke.error') ??
        toManagementErrorMessage(t, list.error, 'user.sessions.load.error')
      }
      loading={list.isLoading}
      preferences={resolvedPreferences}
      revokingOthers={revokingSessionId === null}
      revokingSessionId={revokingSessionId ?? null}
      sessions={list.data?.sessions}
      totalResults={list.data?.totalResults}
      onRevoke={(sessionId: string): void => {
        void run(sessionId);
      }}
      onRevokeOthers={(): void => {
        void run(null);
      }}
    />
  );
};

export default ActiveSessions;
