// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

'use client';

import {
  ManagedSessionListResponse,
  ManagedSessionRevocationResponse,
  SessionQueryKeys,
  toManagementErrorMessage,
} from '@thunderid/node';
import {
  ActiveSessionsProps as ReactActiveSessionsProps,
  BaseActiveSessions,
  ResourceMutationResult,
  ResourceQueryResult,
  useResourceMutation,
  useResourceQuery,
  useTranslation,
} from '@thunderid/react';
import {FC, ReactElement, useMemo, useRef, useState} from 'react';
import getMeSessionsAction from '../../../../server/actions/account/getMeSessionsAction';
import revokeMeSessionAction from '../../../../server/actions/account/revokeMeSessionAction';
import revokeOtherMeSessionsAction from '../../../../server/actions/account/revokeOtherMeSessionsAction';
import useThunderID from '../../../contexts/ThunderID/useThunderID';
import loadMeFromAction from '../../../loadMeFromAction';

/**
 * Props for the ActiveSessions component. Mirrors `@thunderid/react`'s `ActiveSessionsProps`, so a consumer moving
 * between the React and Next.js SDKs calls it the same way.
 */
export type ActiveSessionsProps = ReactActiveSessionsProps;

/**
 * ActiveSessions lists the signed-in user's active sessions. The user can revoke any session other than the
 * current one, or all of them at once, after confirming. Revoking a session signs it out and revokes the
 * tokens its applications were issued.
 *
 * This is the Next.js-specific implementation: it uses `BaseActiveSessions` from `@thunderid/react` for rendering,
 * but loads and revokes through server actions that use the signed-in user's server-held session, so the access
 * token never reaches the browser.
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
  const {preferences: contextPreferences} = useThunderID();
  const resolvedPreferences = useMemo(
    () => ({...contextPreferences, ...preferences, user: {...contextPreferences?.user, ...preferences?.user}}),
    [contextPreferences, preferences],
  );
  const {t} = useTranslation(resolvedPreferences?.i18n);
  // The session whose revoke is running; `null` while revoking every other one, `undefined` for none.
  const [revokingSessionId, setRevokingSessionId] = useState<string | null | undefined>(undefined);
  // Revokes in call order, the running one first. Read live; state lags a render.
  const revokeQueue = useRef<(string | null)[]>([]);

  const list: ResourceQueryResult<ManagedSessionListResponse> = useResourceQuery(
    [SessionQueryKeys.ME_SESSIONS, {limit}],
    () => loadMeFromAction(getMeSessionsAction({limit})),
  );
  const revoke: ResourceMutationResult<ManagedSessionRevocationResponse, string | null> = useResourceMutation(
    (sessionId: string | null) =>
      loadMeFromAction(sessionId ? revokeMeSessionAction(sessionId) : revokeOtherMeSessionsAction()),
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

ActiveSessions.displayName = 'ActiveSessions';

export default ActiveSessions;
