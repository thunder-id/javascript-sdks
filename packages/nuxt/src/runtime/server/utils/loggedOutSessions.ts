// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {LoggedOutSessions, toLogoutRecordStore} from '@thunderid/node';
import {fromNitroStorage, getSessionMount} from './nitroStorage';
import type {ThunderIDNuxtConfig, ThunderIDSessionPayload} from '../../types';
import {useRuntimeConfig} from '#imports';

type BackchannelLogoutConfig = ThunderIDNuxtConfig['backchannelLogout'];

let sessions: LoggedOutSessions | undefined;

function getConfig(): BackchannelLogoutConfig {
  return useRuntimeConfig().thunderid?.backchannelLogout;
}

/**
 * Returns the list of sessions that back-channel logout has ended.
 */
export function getLoggedOutSessions(): LoggedOutSessions {
  if (!sessions) {
    // Recorded where sessions are kept, unless a mount of its own is named, so a logout reaches every instance.
    // An empty mount name, as an unset environment variable leaves it, means none was given.
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- An empty string must fall back too.
    const mount: string | undefined = getConfig()?.store || getSessionMount(useRuntimeConfig().thunderid?.storage);

    sessions = new LoggedOutSessions(
      mount ? toLogoutRecordStore(fromNitroStorage(mount)) : undefined,
      (useRuntimeConfig().public?.thunderid as {vendor?: string} | undefined)?.vendor,
    );
  }

  return sessions;
}

/**
 * Reports whether back-channel logout has ended the session this cookie payload describes.
 */
export async function isSessionLoggedOut(session: ThunderIDSessionPayload): Promise<boolean> {
  if (!getConfig()?.enabled) {
    return false;
  }

  return getLoggedOutSessions().isLoggedOut({
    sid: session.sid,
    startedAt: session.signedInAt ?? session.iat,
    sub: session.sub,
  });
}
