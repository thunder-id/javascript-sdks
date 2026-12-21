// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {SessionQueryKeys, ThunderIDAPIError} from '@thunderid/node';
import {ReactElement} from 'react';
import {beforeEach, describe, expect, it, Mock, vi} from 'vitest';

const BaseActiveSessions: () => null = () => null;
// The in-flight state setter from the component's last render.
let setRevokingSessionId: Mock = vi.fn();

vi.mock('react', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  // Lets the component run outside a renderer.
  useMemo: <T>(factory: () => T): T => factory(),
  useRef: <T>(initial: T): {current: T} => ({current: initial}),
  useState: <T>(initial: T): [T, Mock] => {
    setRevokingSessionId = vi.fn();

    return [initial, setRevokingSessionId];
  },
}));

interface Resource {
  data: unknown;
  error: Error | null;
  isLoading: boolean;
}

const resources: {key: unknown; load: () => unknown}[] = [];
const mutations: {invalidates: () => unknown; run: (variables: unknown) => Promise<unknown>}[] = [];
const mutate: Mock = vi.fn();
let resource: Resource = {data: undefined, error: null, isLoading: false};
let mutationError: Error | null = null;

vi.mock('@thunderid/react', () => ({
  BaseActiveSessions,
  useResourceMutation: (run: (variables: unknown) => Promise<unknown>, invalidates: () => unknown) => {
    mutations.push({invalidates, run});

    return {error: mutationError, isLoading: false, mutate};
  },
  useResourceQuery: (key: unknown, load: () => unknown) => {
    resources.push({key, load});

    return resource;
  },
  useTranslation: () => ({t: (key: string): string => key}),
}));

vi.mock('../../../../contexts/ThunderID/useThunderID', () => ({default: () => ({preferences: {}})}));

const succeed = (): Promise<{data: {sessions: []}; success: true}> =>
  Promise.resolve({data: {sessions: []}, success: true});

// Lets the queued revokes run.
const settle = (): Promise<void> =>
  new Promise((resolve: () => void) => {
    setTimeout(resolve, 0);
  });

const actions: Record<string, Mock> = {
  getMeSessionsAction: vi.fn(succeed),
  revokeMeSessionAction: vi.fn(succeed),
  revokeOtherMeSessionsAction: vi.fn(succeed),
};

Object.keys(actions).forEach((name: string) => {
  vi.doMock(`../../../../../server/actions/account/${name}`, () => ({
    default: (...args: unknown[]): unknown => actions[name](...args) as unknown,
  }));
});

const {default: ActiveSessions} = await import('../ActiveSessions');

type Props = Record<string, (...args: unknown[]) => unknown> & Record<string, unknown>;

beforeEach(() => {
  resources.length = 0;
  mutations.length = 0;
  resource = {data: undefined, error: null, isLoading: false};
  mutationError = null;
  vi.clearAllMocks();
  mutate.mockResolvedValue(undefined);
  Object.values(actions).forEach((action: Mock) => action.mockImplementation(succeed));
});

describe('ActiveSessions (Next.js)', () => {
  it('renders the React Base list with the sessions read through the server action', () => {
    resource = {data: {sessions: [{id: 's-1'}], totalResults: 4}, error: null, isLoading: false};
    const element = ActiveSessions({limit: 5}) as ReactElement<Props>;

    expect(element.type).toBe(BaseActiveSessions);
    expect(element.props['sessions']).toEqual([{id: 's-1'}]);
    expect(element.props['totalResults']).toBe(4);
    expect(element.props['cardLayout']).toBe(true);
    expect(resources[0].key).toEqual([SessionQueryKeys.ME_SESSIONS, {limit: 5}]);

    resources[0].load();
    expect(actions['getMeSessionsAction']).toHaveBeenCalledWith({limit: 5});
  });

  it('offers revoking a session and every other one without any setting', () => {
    const element = ActiveSessions({}) as ReactElement<Props>;

    expect(element.props['onRevoke']).toBeTypeOf('function');
    expect(element.props['onRevokeOthers']).toBeTypeOf('function');
  });

  it('revokes one session through its server action, and the others through theirs', async () => {
    const element = ActiveSessions({}) as ReactElement<Props>;

    element.props['onRevoke']('s-2');
    element.props['onRevokeOthers']();
    await settle();
    expect(mutate.mock.calls).toEqual([['s-2'], [null]]);

    await mutations[0].run('s-2');
    expect(actions['revokeMeSessionAction']).toHaveBeenCalledWith('s-2');
    expect(actions['revokeOtherMeSessionsAction']).not.toHaveBeenCalled();

    await mutations[0].run(null);
    expect(actions['revokeOtherMeSessionsAction']).toHaveBeenCalledWith();
    expect(mutations[0].invalidates()).toEqual([[SessionQueryKeys.ME_SESSIONS]]);
  });

  it('queues a revoke started while another is in flight, and skips a repeat', async () => {
    const waiting: (() => void)[] = [];
    // Holds each revoke until released, oldest first.
    mutate.mockImplementation(
      () =>
        new Promise<void>((resolve: () => void) => {
          waiting.push(resolve);
        }),
    );
    const release = async (): Promise<void> => {
      waiting.shift()?.();
      await settle();
    };
    const element = ActiveSessions({}) as ReactElement<Props>;

    element.props['onRevoke']('s-2');
    element.props['onRevoke']('s-3');
    element.props['onRevoke']('s-2');
    expect(mutate.mock.calls).toEqual([['s-2']]);
    expect(setRevokingSessionId.mock.calls).toEqual([['s-2']]);

    await release();
    expect(mutate.mock.calls).toEqual([['s-2'], ['s-3']]);
    expect(setRevokingSessionId.mock.calls).toEqual([['s-2'], ['s-3']]);

    await release();
    expect(mutate.mock.calls).toEqual([['s-2'], ['s-3']]);
    expect(setRevokingSessionId.mock.calls).toEqual([['s-2'], ['s-3'], [undefined]]);

    element.props['onRevokeOthers']();
    expect(mutate.mock.calls).toEqual([['s-2'], ['s-3'], [null]]);
  });

  it('passes on a refusal from the server action', async () => {
    actions['revokeMeSessionAction'].mockResolvedValue({statusCode: 403, success: false});
    void ActiveSessions({});

    await expect(mutations[0].run('s-2')).rejects.toMatchObject({statusCode: 403});
  });

  it('translates a refusal, preferring the revoke error to the load error', () => {
    resource = {data: undefined, error: new ThunderIDAPIError('x', 'y', 'nextjs', 403), isLoading: false};

    expect((ActiveSessions({}) as ReactElement<Props>).props['error']).toBe('admin.common.errors.forbidden');

    mutationError = new Error('network');
    expect((ActiveSessions({}) as ReactElement<Props>).props['error']).toBe('user.sessions.revoke.error');
  });
});
