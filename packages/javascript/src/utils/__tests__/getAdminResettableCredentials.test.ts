// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import {EntityTypeSchema} from '../../models/entity-type';
import getAdminResettableCredentials, {isAdminCredentialResetHeld} from '../getAdminResettableCredentials';

describe('getAdminResettableCredentials', () => {
  it('lists the text credentials, in schema order', () => {
    const schema: EntityTypeSchema = {
      email: {type: 'email'},
      password: {credential: true, type: 'string'},
      pin: {credential: true, type: 'string'},
      username: {type: 'string'},
    };

    expect(getAdminResettableCredentials(schema)).toEqual(['password', 'pin']);
  });

  it('leaves out number credentials and attributes that are not credentials', () => {
    const schema: EntityTypeSchema = {
      code: {credential: true, type: 'number'},
      nickname: {credential: false, type: 'string'},
      verified: {type: 'boolean'},
    };

    expect(getAdminResettableCredentials(schema)).toEqual([]);
  });

  it('returns nothing without a schema', () => {
    expect(getAdminResettableCredentials(undefined)).toEqual([]);
  });
});

describe('isAdminCredentialResetHeld', () => {
  it.each([
    ['SUSPENDED', true],
    ['EXPIRED', true],
    ['LOCKED', false],
    ['ACTIVE', false],
    [undefined, false],
  ] as const)('holds the reset for %s: %s', (status, held) => {
    expect(isAdminCredentialResetHeld(status)).toBe(held);
  });
});
