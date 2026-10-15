// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import {ManagedSession} from '../../models/managed-session';
import {TranslationFn} from '../../models/translation';
import describeSessionList from '../describeSessionList';

const t: TranslationFn = (key: string, params?: Record<string, string | number>): string =>
  params ? `${key} ${JSON.stringify(params)}` : key;

const session = (id: string, isCurrent: boolean): ManagedSession => ({
  authenticatedAt: '',
  createdAt: '',
  id,
  isCurrent,
  lastActiveAt: '',
  participants: [],
  subjectId: 'user-1',
  type: 'SSO',
});

describe('describeSessionList', () => {
  it('lists the current session first and keeps the server order for the rest', () => {
    const {sessions} = describeSessionList([session('a', false), session('b', true), session('c', false)], 3, t);

    expect(sessions.map(({id}) => id)).toEqual(['b', 'a', 'c']);
  });

  it('counts every session the server reports, not only the listed page', () => {
    expect(describeSessionList([session('a', true)], 12, t)).toMatchObject({
      summary: 'user.sessions.summary {"count":12}',
      totalResults: 12,
    });
  });

  it('says a lone current session is the only one, and says nothing for a lone other session', () => {
    expect(describeSessionList([session('a', true)], undefined, t).summary).toBe('user.sessions.summary.only');
    expect(describeSessionList([session('a', false)], undefined, t).summary).toBeNull();
    expect(describeSessionList([], undefined, t).summary).toBeNull();
  });

  it('offers revoking the other sessions only when there are some and the current one is known', () => {
    expect(describeSessionList([session('a', true), session('b', false)], 2, t).hasOtherSessions).toBe(true);
    expect(describeSessionList([session('a', true)], 1, t).hasOtherSessions).toBe(false);
    // The current session is on another page.
    expect(describeSessionList([session('b', false)], 2, t).hasOtherSessions).toBe(true);
    // No session is the current one, so revoking "the others" would revoke them all.
    expect(describeSessionList([session('a', false), session('b', false)], 2, t).hasOtherSessions).toBe(false);
  });

  it('leaves the given list unchanged', () => {
    const list: ManagedSession[] = [session('a', false), session('b', true)];

    describeSessionList(list, 2, t);

    expect(list.map(({id}) => id)).toEqual(['a', 'b']);
  });
});
