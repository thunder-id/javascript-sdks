// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ManagedSession} from '../models/managed-session';
import {TranslationFn} from '../models/translation';

/**
 * What a session list shows, worked out the same way by every SDK's `ActiveSessions`.
 */
export interface SessionListDescription {
  /**
   * Whether there are sessions to revoke with "revoke all others": some session other than the current one, while
   * the current one is listed or is on another page. The server keeps the current session either way.
   */
  hasOtherSessions: boolean;
  /**
   * The sessions, the current one first and the rest in the server's order, most recently active first.
   */
  sessions: ManagedSession[];
  /**
   * The line under the heading, already translated. Null for a lone session that isn't this device, since "your only
   * active session" would be wrong there.
   */
  summary: string | null;
  /**
   * How many sessions the user has in all, not only the listed page.
   */
  totalResults: number;
}

/**
 * Describes a page of the signed-in user's sessions for display: their order, the summary line and whether revoking
 * every other session applies.
 *
 * @param sessions - The listed sessions.
 * @param totalResults - How many sessions the user has in all, when `sessions` is one page of them. Defaults to the
 * number of `sessions`.
 * @param t - Translates the `user.sessions.summary` and `user.sessions.summary.only` keys.
 * @returns The description.
 */
const describeSessionList = (
  sessions: ManagedSession[],
  totalResults: number | undefined,
  t: TranslationFn,
): SessionListDescription => {
  const total: number = totalResults ?? sessions.length;
  const currentListed: boolean = sessions.some((session: ManagedSession) => session.isCurrent);
  let summary: string | null = null;

  if (total > 1) {
    summary = t('user.sessions.summary', {count: total});
  } else if (sessions[0]?.isCurrent) {
    summary = t('user.sessions.summary.only');
  }

  return {
    hasOtherSessions:
      sessions.some((session: ManagedSession) => !session.isCurrent) && (currentListed || total > sessions.length),
    sessions: [...sessions].sort((a: ManagedSession, b: ManagedSession) => Number(b.isCurrent) - Number(a.isCurrent)),
    summary,
    totalResults: total,
  };
};

export default describeSessionList;
