// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {isValidElement, ReactElement, Suspense} from 'react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import ThunderIDServerProvider from '../ThunderIDProvider';

const {client, unstableRethrow} = vi.hoisted(() => ({
  client: {
    getConfiguration: vi.fn(),
    initialize: vi.fn(),
    isInitialized: true,
  },
  unstableRethrow: vi.fn(),
}));

vi.mock('../getClient', () => ({default: () => client}));
vi.mock('next/navigation', () => ({unstable_rethrow: unstableRethrow}));

describe('ThunderIDServerProvider', () => {
  beforeEach(() => {
    client.initialize.mockReset();
    client.getConfiguration.mockReset();
    unstableRethrow.mockReset();
  });

  afterEach(() => {
    delete process.env['__NEXT_CACHE_COMPONENTS'];
  });

  it('wraps its content in a Suspense boundary when cacheComponents is on', async () => {
    process.env['__NEXT_CACHE_COMPONENTS'] = 'true';

    const element = (await ThunderIDServerProvider({children: null})) as ReactElement;

    expect(isValidElement(element)).toBe(true);
    expect(element.type).toBe(Suspense);
    expect(client.initialize).not.toHaveBeenCalled();
  });

  it('renders its content directly when cacheComponents is off', async () => {
    client.initialize.mockRejectedValue(new Error('discovery failed'));

    await expect(ThunderIDServerProvider({children: null})).rejects.toMatchObject({
      code: 'next-ConfigurationError-001',
    });
    expect(client.initialize).toHaveBeenCalledTimes(1);
  });

  it('lets Next.js rethrow its own prerender errors before reporting a failed initialization', async () => {
    const prerenderError = new Error('During prerendering, `headers()` rejects when the prerender is complete.');
    unstableRethrow.mockImplementation((error: unknown) => {
      throw error;
    });
    client.initialize.mockRejectedValue(prerenderError);

    await expect(ThunderIDServerProvider({children: null})).rejects.toBe(prerenderError);
    expect(unstableRethrow).toHaveBeenCalledWith(prerenderError);
  });
});
