// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import {getStorageKey, getStorageScope} from '../utils/storageKeys';

describe('storage keys', () => {
  it('names the instance and the client, with `_` for a client without a client id', () => {
    expect(getStorageScope(0, 'CONSOLE')).toBe('0:CONSOLE');
    expect(getStorageScope(1)).toBe('1:_');
  });

  it('tells apart applications without a client id by their application id', () => {
    expect(getStorageScope(0, undefined, 'app-1')).toBe('0:app-1');
    expect(getStorageScope(0, 'CONSOLE', 'app-1')).toBe('0:CONSOLE');
  });

  it('builds <vendor>:<instance>:<client id>:<store>[:<id>]', () => {
    expect(getStorageKey(undefined, getStorageScope(0, 'CONSOLE'), 'session', 'abc')).toBe(
      'thunderid:0:CONSOLE:session:abc',
    );
    expect(getStorageKey('acme', getStorageScope(0, 'CONSOLE'), 'persisted')).toBe('acme:0:CONSOLE:persisted');
  });

  it('encodes a client id or id with a separator in it, so the segments stay in place', () => {
    expect(getStorageKey(undefined, getStorageScope(0, 'https://app.example.com'), 'session', 'a:b')).toBe(
      'thunderid:0:https%3A%2F%2Fapp.example.com:session:a%3Ab',
    );
  });
});
