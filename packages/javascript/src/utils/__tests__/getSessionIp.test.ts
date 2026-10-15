// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import getSessionIp from '../getSessionIp';

describe('getSessionIp', () => {
  it('prefers where the session was last used', () => {
    expect(getSessionIp({creationIp: '198.51.100.1', lastActiveIp: '203.0.113.7'})).toBe('203.0.113.7');
  });

  it('falls back to where the session signed in, then to nothing', () => {
    expect(getSessionIp({creationIp: '198.51.100.1'})).toBe('198.51.100.1');
    expect(getSessionIp({})).toBeUndefined();
  });
});
