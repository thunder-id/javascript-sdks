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
import {FC, ReactElement, useMemo, useState} from 'react';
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
  // The session whose revoke is in flight; `null` while revoking every other one.
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);

  const list: ResourceQueryResult<ManagedSessionListResponse> = useResourceQuery(
    [SessionQueryKeys.ME_SESSIONS, {limit}],
    () => loadMeFromAction(getMeSessionsAction({limit})),
  );
  const revoke: ResourceMutationResult<ManagedSessionRevocationResponse, string | null> = useResourceMutation(
    (sessionId: string | null) =>
      loadMeFromAction(sessionId ? revokeMeSessionAction(sessionId) : revokeOtherMeSessionsAction()),
    () => [[SessionQueryKeys.ME_SESSIONS]],
  );

  const run = async (sessionId: string | null): Promise<void> => {
    setRevokingSessionId(sessionId);
    await revoke.mutate(sessionId);
    setRevokingSessionId(null);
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
      revokingOthers={revoke.isLoading && revokingSessionId === null}
      revokingSessionId={revoke.isLoading ? revokingSessionId : null}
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
