// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {getVendorPrefix} from '@thunderid/browser';
import {afterEach, describe, expect, it} from 'vitest';
import formatConfigSource from '../formatConfigSource';
import {isDevelopmentMode} from '../isDevtoolsEnabled';
import {clearOverrides, loadOpen, loadOverrides, saveOpen, saveOverrides} from '../overridesStore';
import {flatten, getAt, setAt, unsetAt} from '../path';
import sanitizeOverrides from '../sanitizeOverrides';

afterEach(() => {
  window.sessionStorage.clear();
});

describe('path', () => {
  it('reads, sets and removes a value at a dotted path without changing the source', () => {
    const source: Record<string, unknown> = {preferences: {theme: {mode: 'dark'}}};
    const set: Record<string, unknown> = setAt(source, 'preferences.theme.direction', 'rtl');

    expect(getAt(set, 'preferences.theme.direction')).toBe('rtl');
    expect(getAt(source, 'preferences.theme.direction')).toBeUndefined();
    expect(unsetAt(set, 'preferences.theme.direction')).toEqual(source);
  });

  it('drops the objects a removal leaves empty', () => {
    expect(unsetAt({a: {b: {c: 1}}, d: 2}, 'a.b.c')).toEqual({d: 2});
  });

  it('refuses a path through the prototype', () => {
    expect(setAt({}, '__proto__.polluted', true)).toEqual({});
    expect(getAt({}, 'constructor.name')).toBeUndefined();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('lists leaves as dotted paths', () => {
    expect(flatten({a: {b: 1, c: ['x']}, d: 'y'})).toEqual({'a.b': 1, 'a.c': ['x'], d: 'y'});
  });
});

describe('sanitizeOverrides', () => {
  it('returns nothing for anything that is not an object', () => {
    expect(sanitizeOverrides('baseUrl')).toEqual({});
    expect(sanitizeOverrides(null)).toEqual({});
    expect(sanitizeOverrides([1])).toEqual({});
  });

  it('never keeps a client secret or the keys the application owns', () => {
    expect(
      sanitizeOverrides({
        clientId: 'app',
        clientSecret: 'secret',
        instanceId: 2,
        sessionSecret: 'secret',
        storage: 'localStorage',
        vendor: 'other',
      }),
    ).toEqual({clientId: 'app'});
  });

  it('keeps only http and https addresses', () => {
    expect(
      sanitizeOverrides({
        afterSignInUrl: 'javascript:alert(1)',
        baseUrl: 'https://localhost:8090',
        endpoints: {authorization: 'data:text/html,x', token: 'https://localhost:8090/oauth2/token'},
        signInUrl: 'not a url',
      }),
    ).toEqual({baseUrl: 'https://localhost:8090', endpoints: {token: 'https://localhost:8090/oauth2/token'}});
  });

  it('drops a secret at any depth, and a key that would read as a path', () => {
    expect(
      sanitizeOverrides({
        tokenRequest: {params: {'a.b': 'shadow', a: {b: 'kept'}, client_secret: 'x', resource: 'api'}},
      }),
    ).toEqual({tokenRequest: {params: {a: {b: 'kept'}, resource: 'api'}}});
  });

  it('takes a path on the app only where the SDK navigates within the app', () => {
    expect(
      sanitizeOverrides({
        afterSignInUrl: '/home',
        baseUrl: '/api',
        signInUrl: '//evil.test',
        signUpUrl: '/\\evil.test',
      }),
    ).toEqual({afterSignInUrl: '/home'});
  });

  it('drops prototype keys and values that are not plain data', () => {
    const parsed: unknown = JSON.parse('{"__proto__": {"polluted": true}, "scopes": "openid", "prompt": null}');

    expect(sanitizeOverrides(parsed)).toEqual({scopes: 'openid'});
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('formatConfigSource', () => {
  it('writes the changes as an object literal', () => {
    expect(formatConfigSource({baseUrl: "https://it's.example", preferences: {theme: {mode: 'dark'}}})).toBe(
      [
        'const config = {',
        "  baseUrl: 'https://it\\'s.example',",
        '  preferences: {',
        '    theme: {',
        "      mode: 'dark',",
        '    },',
        '  },',
        '};',
      ].join('\n'),
    );
  });

  it('escapes line breaks and quotes, so the code stays valid', () => {
    const source: string = formatConfigSource({tokenRequest: {params: {note: "it's\nhere\\"}}});

    expect(source).toContain("note: 'it\\'s\\nhere\\\\'");
  });

  it('says so when nothing has changed', () => {
    expect(formatConfigSource({})).toBe('// Nothing changed yet.');
  });
});

describe('overridesStore', () => {
  it('keeps overrides and the open state in the tab, under the vendor’s name', () => {
    saveOverrides({clientId: 'app'}, 'acme');
    saveOpen(true, 'acme');

    expect(loadOverrides('acme')).toEqual({clientId: 'app'});
    expect(loadOpen('acme')).toBe(true);
    expect(loadOverrides()).toEqual({});
    expect(window.sessionStorage.getItem('acme-devtools')).not.toBeNull();
    expect(window.localStorage.getItem('acme-devtools')).toBeNull();

    clearOverrides('acme');

    expect(loadOverrides('acme')).toEqual({});
    expect(loadOpen('acme')).toBe(true);
  });

  it('sanitizes what it reads, so a planted value is not applied', () => {
    window.sessionStorage.setItem(
      `${getVendorPrefix()}-devtools`,
      JSON.stringify({overrides: {baseUrl: 'javascript:alert(1)', clientSecret: 'secret', scopes: 'openid'}}),
    );

    expect(loadOverrides()).toEqual({scopes: 'openid'});
  });

  it('treats malformed storage as nothing stored', () => {
    window.sessionStorage.setItem(`${getVendorPrefix()}-devtools`, '{not json');

    expect(loadOverrides()).toEqual({});
  });
});

describe('isDevelopmentMode', () => {
  it('allows any stated build mode other than production', () => {
    expect(isDevelopmentMode('development')).toBe(true);
    expect(isDevelopmentMode('test')).toBe(true);
  });

  it('refuses a production build, and a build mode that is unknown', () => {
    expect(isDevelopmentMode('production')).toBe(false);
    expect(isDevelopmentMode('')).toBe(false);
    expect(isDevelopmentMode(undefined)).toBe(false);
  });
});
