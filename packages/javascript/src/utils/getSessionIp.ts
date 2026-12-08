// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ManagedSession} from '../models/managed-session';

/**
 * The IP address to show for a session: where it was last used, or where it signed in when no later use was recorded.
 *
 * @param session - The session.
 * @returns The IP address, or undefined when the server recorded none.
 */
const getSessionIp = (session: Pick<ManagedSession, 'creationIp' | 'lastActiveIp'>): string | undefined =>
  session.lastActiveIp ?? session.creationIp;

export default getSessionIp;
