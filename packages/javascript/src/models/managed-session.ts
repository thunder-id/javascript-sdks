// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ApiPaginationLink} from './api';

/**
 * An application, or an agent with its own OAuth client, that has used a session.
 */
export interface ManagedSessionParticipant {
  /**
   * The application's ID, or the agent's.
   */
  appId: string;
  /**
   * The application's logo URL. Left out when it sets none or can't be found. It comes from the server, so check
   * its scheme before rendering it.
   */
  appLogoUrl?: string;
  /**
   * The application's name, or the agent's display value. Left out when neither can be found.
   */
  appName?: string;
  /**
   * Only in a revocation response, when `notification` is `requested` or `failed`: how the application is asked to
   * sign out.
   */
  channel?: 'backchannel_logout';
  /**
   * Only in a revocation response. `revoked` when the application's grant in the session was revoked; `none_held`
   * when its tokens stay valid, because it held none or token revocation is off.
   */
  credentials?: 'none_held' | 'revoked';
  firstJoinedAt: string;
  lastActiveAt: string;
  /**
   * Only in a revocation response. `requested` when a sign-out request was queued for the application, which doesn't
   * say it was delivered; `not_supported` when the application takes none; `failed` when it couldn't be queued.
   */
  notification?: 'failed' | 'not_supported' | 'requested';
  /**
   * The organization unit the application signed in under. Left out when the sign-in had none.
   */
  ouId?: string;
  /**
   * Whether the participant is an application or an agent. Left out when neither can be found.
   */
  type?: 'agent' | 'app';
}

/**
 * A live session recorded by the ThunderID server.
 *
 * This is a server record, distinct from {@link SessionData}, which holds the tokens the SDK stores for the signed-in
 * user.
 */
export interface ManagedSession {
  absoluteExpiresAt?: string;
  authenticatedAt: string;
  createdAt: string;
  creationIp?: string;
  id: string;
  idleExpiresAt?: string;
  /**
   * Only on the signed-in user's own sessions: whether this session issued the access token the request was made
   * with. Every session can be false, such as when the token came from an earlier grant of the same application.
   */
  isCurrent?: boolean;
  lastActiveAt: string;
  lastActiveIp?: string;
  /**
   * The applications and agents that have used the session, first joined first.
   */
  participants: ManagedSessionParticipant[];
  /**
   * The display value of the user or agent the session belongs to. Never set on the signed-in user's own sessions.
   */
  subjectDisplayName?: string;
  /**
   * The ID of the user or agent the session belongs to.
   */
  subjectId: string;
  /**
   * Whom the session belongs to. Left out when the user or agent can't be found.
   */
  subjectType?: 'agent' | 'user';
  /**
   * `SSO` when later sign-ins can reuse the session; `DIRECT` when it was recorded for one sign-in alone.
   */
  type: 'DIRECT' | 'SSO';
  /**
   * The User-Agent of the client that created the session, as that client sent it. Render it as plain text only.
   */
  userAgent?: string;
}

/**
 * One page of sessions.
 */
export interface ManagedSessionListResponse {
  count: number;
  links?: ApiPaginationLink[];
  sessions: ManagedSession[];
  startIndex: number;
  totalResults: number;
}

/**
 * The sessions a revocation ended, each with what revoking it did for each of its applications. Empty when there was
 * nothing to revoke.
 */
export interface ManagedSessionRevocationResponse {
  sessions: ManagedSession[];
}
