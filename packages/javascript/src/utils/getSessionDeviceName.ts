// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import describeUserAgent from './describeUserAgent';
import {ManagedSession} from '../models/managed-session';
import {TranslationFn} from '../models/translation';

/**
 * Names the device a session was created on from its User-Agent, such as "Chrome on Windows". A mobile SDK's
 * User-Agent names no browser, so the session's first application stands in for one.
 *
 * @param session - The session.
 * @param t - Translates the `user.sessions.device` and `user.sessions.unknown_device` keys.
 * @returns The device's name, as plain text.
 */
const getSessionDeviceName = (
  session: Pick<ManagedSession, 'participants' | 'userAgent'>,
  t: TranslationFn,
): string => {
  const {browser, device, os} = describeUserAgent(session.userAgent);
  const client: string | undefined = browser ?? session.participants[0]?.appName;
  const place: string | undefined = device ?? os;

  if (client && place) {
    return t('user.sessions.device', {browser: client, os: place});
  }

  return client ?? place ?? t('user.sessions.unknown_device');
};

export default getSessionDeviceName;
