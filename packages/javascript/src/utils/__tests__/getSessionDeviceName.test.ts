// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import {TranslationFn} from '../../models/translation';
import getSessionDeviceName from '../getSessionDeviceName';

const t: TranslationFn = (key: string, params?: Record<string, string | number>): string =>
  params ? `${key} ${JSON.stringify(params)}` : key;

const app = {appId: 'app-1', appName: 'Quickstart', firstJoinedAt: '', lastActiveAt: ''};

describe('getSessionDeviceName', () => {
  it('names the browser and the operating system', () => {
    expect(
      getSessionDeviceName(
        {
          participants: [app],
          userAgent:
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
        },
        t,
      ),
    ).toBe('user.sessions.device {"browser":"Chrome","os":"Windows"}');
  });

  it('puts the first application in place of the browser a mobile SDK does not name', () => {
    expect(
      getSessionDeviceName({participants: [app], userAgent: 'ThunderID-Android/1.4.0 (Android 14; Google Pixel 8)'}, t),
    ).toBe('user.sessions.device {"browser":"Quickstart","os":"Google Pixel 8"}');
  });

  it('falls back to what it knows, then to an unknown device', () => {
    expect(getSessionDeviceName({participants: [app]}, t)).toBe('Quickstart');
    expect(getSessionDeviceName({participants: []}, t)).toBe('user.sessions.unknown_device');
  });
});
