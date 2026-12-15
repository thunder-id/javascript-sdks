// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {flushPromises, mount} from '@vue/test-utils';
import {afterEach, beforeEach, describe, expect, it, vi, type Mock} from 'vitest';
import {defineComponent, h, inject} from 'vue';
import getUsersMeMeta from '../../api/account/getUsersMeMeta';
import {USER_KEY} from '../../keys';
import type {UserContextValue} from '../../models/contexts';
import ThunderIDProvider from '../../providers/ThunderIDProvider';

const client = vi.hoisted(() => ({
  getConfiguration: vi.fn(),
  getCurrentOrganizationUnit: vi.fn(),
  getDecodedIdToken: vi.fn(),
  getDiscoveryResponse: vi.fn(),
  initialize: vi.fn(),
  isInitialized: vi.fn(),
  isLoading: vi.fn(() => false),
  isSignedIn: vi.fn(),
  on: vi.fn(),
}));

vi.mock('../../ThunderIDVueClient', () => ({
  default: vi.fn().mockImplementation(function MockClient() {
    return client;
  }),
}));

vi.mock('../../api/account/getUsersMe', () => ({default: vi.fn().mockResolvedValue({id: 'u'})}));
vi.mock('../../api/account/getUsersMeMeta', () => ({default: vi.fn()}));

const mountProvider = async (): Promise<UserContextValue> => {
  let context: UserContextValue | undefined;
  const Probe = defineComponent({
    setup() {
      context = inject<UserContextValue>(USER_KEY);
      return () => h('div');
    },
  });

  mount(ThunderIDProvider, {
    props: {baseUrl: 'https://localhost:8090', clientId: 'client'},
    slots: {default: () => h(Probe)},
  });
  await flushPromises();

  return context!;
};

describe('ThunderIDProvider user metadata', () => {
  beforeEach(() => {
    client.initialize.mockResolvedValue(true);
    client.getConfiguration.mockResolvedValue({});
    client.isInitialized.mockResolvedValue(true);
    client.isSignedIn.mockResolvedValue(true);
    client.getDecodedIdToken.mockResolvedValue({sub: 'u'});
    client.getCurrentOrganizationUnit.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('reads the self-service flow handles from the same /users/me/meta response as the schema', async () => {
    (getUsersMeMeta as Mock).mockResolvedValue({
      flows: {attributeVerification: {handle: 'email-link-self-verification'}},
      schema: {email: {type: 'email'}},
    });

    const user: UserContextValue = await mountProvider();

    expect(user.userSchema?.value).toEqual({email: {type: 'email'}});
    expect(user.selfFlows?.value).toEqual({attributeVerification: {handle: 'email-link-self-verification'}});
    expect(getUsersMeMeta).toHaveBeenCalledTimes(1);
  });

  it('leaves the self-service flow handles unset when /users/me/meta names none', async () => {
    (getUsersMeMeta as Mock).mockResolvedValue({schema: {email: {type: 'email'}}});

    const user: UserContextValue = await mountProvider();

    expect(user.userSchema?.value).toEqual({email: {type: 'email'}});
    expect(user.selfFlows?.value).toBeNull();
  });

  it('leaves the self-service flow handles unset when /users/me/meta fails', async () => {
    (getUsersMeMeta as Mock).mockRejectedValue(new Error('offline'));

    const user: UserContextValue = await mountProvider();

    expect(getUsersMeMeta).toHaveBeenCalledTimes(1);
    expect(user.selfFlows?.value).toBeNull();
  });
});
