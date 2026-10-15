// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {Mock, beforeEach, describe, expect, it, vi} from 'vitest';
import getMeSessions from '../getMeSessions';
import revokeMeSession from '../revokeMeSession';
import revokeMeSessions from '../revokeMeSessions';

const {mockBase, mockCreateFetcher} = vi.hoisted(() => ({
  mockBase: {
    getMeSessions: vi.fn(),
    revokeMeSession: vi.fn(),
    revokeMeSessions: vi.fn(),
  } as Record<string, Mock>,
  mockCreateFetcher: vi.fn() as Mock,
}));

vi.mock('@thunderid/browser', () => ({
  createHttpClientFetcher: (...args: unknown[]): unknown => mockCreateFetcher(...args) as unknown,
  getMeSessions: (...args: unknown[]): unknown => mockBase['getMeSessions'](...args) as unknown,
  revokeMeSession: (...args: unknown[]): unknown => mockBase['revokeMeSession'](...args) as unknown,
  revokeMeSessions: (...args: unknown[]): unknown => mockBase['revokeMeSessions'](...args) as unknown,
}));

const baseUrl = 'https://localhost:8090';

const calls: [string, (fetcher?: Mock) => Promise<unknown>, Record<string, unknown>][] = [
  ['getMeSessions', (fetcher) => getMeSessions({baseUrl, fetcher, instanceId: 2, limit: 5}), {baseUrl, limit: 5}],
  [
    'revokeMeSession',
    (fetcher) => revokeMeSession({baseUrl, fetcher, instanceId: 2, sessionId: 's-1'}),
    {baseUrl, sessionId: 's-1'},
  ],
  [
    'revokeMeSessions',
    (fetcher) => revokeMeSessions({baseUrl, excludeCurrent: true, fetcher, instanceId: 2}),
    {baseUrl, excludeCurrent: true},
  ],
];

describe('session self-service functions (React)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.values(mockBase).forEach((mock: Mock) => mock.mockResolvedValue(undefined));
  });

  it.each(calls)(
    "%s uses the SDK's HTTP client, which attaches the access token, for the instance",
    async (name, call, expected) => {
      const fetcher: Mock = vi.fn();
      mockCreateFetcher.mockReturnValue(fetcher);

      await call();

      expect(mockCreateFetcher).toHaveBeenCalledWith(2);
      expect(mockBase[name]).toHaveBeenCalledWith({...expected, fetcher});
    },
  );

  it.each(calls)('%s keeps a fetcher the caller supplies', async (name, call) => {
    const fetcher: Mock = vi.fn();

    await call(fetcher);

    expect(mockCreateFetcher).not.toHaveBeenCalled();
    expect(mockBase[name].mock.calls[0][0]).toMatchObject({fetcher});
  });
});
