// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {flushPromises, mount} from '@vue/test-utils';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {defineComponent, h, inject} from 'vue';
import {THUNDERID_KEY} from '../../keys';
import type {ThunderIDContext} from '../../models/contexts';
import ThunderIDProvider from '../../providers/ThunderIDProvider';

const client = vi.hoisted(() => ({
  getConfiguration: vi.fn(),
  getDiscoveryResponse: vi.fn(),
  initialize: vi.fn(),
  isInitialized: vi.fn(),
  isLoading: vi.fn(() => false),
  isSignedIn: vi.fn(),
  on: vi.fn(),
  reInitialize: vi.fn(),
}));

vi.mock('../../ThunderIDVueClient', () => ({
  default: vi.fn().mockImplementation(function MockClient() {
    return client;
  }),
}));

vi.mock('../../api/account/getUsersMe', () => ({default: vi.fn().mockRejectedValue(new Error('offline'))}));
vi.mock('../../api/account/getUsersMeMeta', () => ({default: vi.fn().mockResolvedValue({})}));

const mountProvider = async (): Promise<ThunderIDContext> => {
  let context: ThunderIDContext | undefined;
  const Probe = defineComponent({
    setup() {
      context = inject<ThunderIDContext>(THUNDERID_KEY);
      return () => h('div');
    },
  });

  mount(ThunderIDProvider, {
    props: {
      baseUrl: 'https://localhost:8090',
      clientId: 'client',
      preferences: {theme: {direction: 'rtl'}, user: {fetchUserProfile: false}},
    },
    slots: {default: () => h(Probe)},
  });
  await flushPromises();

  return context!;
};

describe('ThunderIDProvider reInitialize', () => {
  beforeEach(() => {
    client.initialize.mockResolvedValue(true);
    client.getConfiguration.mockResolvedValue({});
    client.isInitialized.mockResolvedValue(true);
    client.isSignedIn.mockResolvedValue(false);
    client.reInitialize.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('applies preferences on top of the provider’s own, without re-initializing the client', async () => {
    const context: ThunderIDContext = await mountProvider();

    await expect(context.reInitialize({preferences: {theme: {mode: 'dark'}}})).resolves.toBe(true);

    expect(context.preferences).toEqual({theme: {direction: 'rtl', mode: 'dark'}, user: {fetchUserProfile: false}});
    expect(client.reInitialize).not.toHaveBeenCalled();
  });

  it('replaces the preferences of an earlier call, so an empty object removes them', async () => {
    const context: ThunderIDContext = await mountProvider();

    await context.reInitialize({preferences: {theme: {mode: 'dark'}}});
    await context.reInitialize({preferences: {}});

    expect(context.preferences).toEqual({theme: {direction: 'rtl'}, user: {fetchUserProfile: false}});
  });

  it('re-initializes the client with the rest of the configuration, and not the preferences', async () => {
    const context: ThunderIDContext = await mountProvider();

    await context.reInitialize({preferences: {theme: {mode: 'dark'}}, scopes: 'openid email'});

    expect(client.reInitialize).toHaveBeenCalledWith({scopes: 'openid email'});
    expect(context.preferences?.theme?.mode).toBe('dark');
  });
});
