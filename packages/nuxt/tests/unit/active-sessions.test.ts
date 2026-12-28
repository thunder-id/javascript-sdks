// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, @typescript-eslint/no-explicit-any, @typescript-eslint/explicit-function-return-type */

import {SessionQueryKeys, ThunderIDAPIError} from '@thunderid/browser';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {effectScope, shallowRef} from 'vue';

const fetchMock = vi.fn();
const mutate = vi.fn();
const mutationLoading = shallowRef(false);
const resources: {key: () => unknown; load: () => Promise<unknown>}[] = [];
const mutations: {invalidates: () => unknown; run: (variables?: unknown) => Promise<unknown>}[] = [];
let resource: {data: unknown; error: Error | null};
let mutationError: Error | null;

vi.mock('@thunderid/vue', () => ({
  BaseActiveSessions: {name: 'BaseActiveSessions'},
  useI18n: () => ({t: (key: string) => key}),
  useResourceMutation: (run: any, invalidates: any) => {
    mutations.push({invalidates, run});

    return {error: shallowRef(mutationError), isLoading: mutationLoading, mutate};
  },
  useResourceQuery: (key: any, load: any) => {
    resources.push({key, load});

    return {data: shallowRef(resource.data), error: shallowRef(resource.error), isLoading: shallowRef(false)};
  },
}));

const {default: ActiveSessions} = await import('../../src/runtime/components/account/ActiveSessions');

const setup = (props: Record<string, unknown>, slots: Record<string, unknown> = {}) => {
  const scope = effectScope();
  const render = scope.run(() =>
    (ActiveSessions as any).setup({cardLayout: true, className: '', ...props}, {attrs: {}, emit: vi.fn(), slots}),
  );

  return {children: () => render().children as any, props: () => render().props as any, scope};
};

// Lets the queued revokes run.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ActiveSessions (Nuxt)', () => {
  beforeEach(() => {
    resources.length = 0;
    mutations.length = 0;
    resource = {data: undefined, error: null};
    mutationError = null;
    mutationLoading.value = false;
    fetchMock.mockResolvedValue({sessions: []});
    mutate.mockResolvedValue(undefined);
    vi.stubGlobal('$fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('lists the sessions through the server route', async () => {
    resource = {data: {sessions: [{id: 's-1'}], totalResults: 4}, error: null};
    const {props, scope} = setup({limit: 5});

    expect(props().sessions).toEqual([{id: 's-1'}]);
    expect(props().totalResults).toBe(4);
    expect(resources[0].key()).toEqual([SessionQueryKeys.ME_SESSIONS, {limit: 5}]);

    await resources[0].load();
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/user/sessions', {query: {limit: 5}});
    scope.stop();
  });

  it('revokes one session through its route, and the others through the collection route', async () => {
    const {props, scope} = setup({});

    props().onRevoke('s/1');
    props().onRevokeOthers();
    await settle();
    expect(mutate.mock.calls).toEqual([['s/1'], [null]]);

    await mutations[0].run('s/1');
    expect(fetchMock).toHaveBeenLastCalledWith('/api/auth/user/sessions/s%2F1', {method: 'DELETE'});
    await mutations[0].run(null);
    expect(fetchMock).toHaveBeenLastCalledWith('/api/auth/user/sessions', {method: 'DELETE'});
    expect(mutations[0].invalidates()).toEqual([[SessionQueryKeys.ME_SESSIONS]]);
    scope.stop();
  });

  it('queues a revoke started while another is in flight, and skips a repeat', async () => {
    const waiting: (() => void)[] = [];
    // Holds each revoke until released, oldest first, loading meanwhile as the mutation does.
    mutate.mockImplementation(() => {
      mutationLoading.value = true;

      return new Promise<void>((resolve) => {
        waiting.push(() => {
          mutationLoading.value = false;
          resolve();
        });
      });
    });
    const release = async () => {
      waiting.shift()?.();
      await settle();
    };
    const {props, scope} = setup({});

    props().onRevoke('s-1');
    props().onRevoke('s-2');
    props().onRevoke('s-1');
    expect(mutate.mock.calls).toEqual([['s-1']]);
    expect(props().revokingSessionId).toBe('s-1');

    await release();
    expect(mutate.mock.calls).toEqual([['s-1'], ['s-2']]);
    expect(props().revokingSessionId).toBe('s-2');

    await release();
    expect(mutate.mock.calls).toEqual([['s-1'], ['s-2']]);
    expect(props().revokingSessionId).toBeNull();

    props().onRevokeOthers();
    expect(mutate.mock.calls).toEqual([['s-1'], ['s-2'], [null]]);
    expect(props().revokingOthers).toBe(true);
    scope.stop();
  });

  it('translates a refusal without the server reply, preferring the revoke error', () => {
    resource = {data: undefined, error: new ThunderIDAPIError('x', 'y', 'nuxt', 403)};
    const first = setup({});

    expect(first.props().error).toBe('admin.common.errors.forbidden');
    first.scope.stop();

    mutationError = new Error('network');
    const second = setup({});

    expect(second.props().error).toBe('user.sessions.revoke.error');
    second.scope.stop();
  });

  it('hands a custom render the default slot', () => {
    const slot = vi.fn();
    const {children, scope} = setup({}, {default: slot});

    expect(children().default).toBe(slot);
    scope.stop();
  });
});
