// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {flushPromises, mount} from '@vue/test-utils';
import {describe, expect, it, vi} from 'vitest';
import {ref} from 'vue';
import BaseAcceptInvite from '../../../components/auth/accept-invite/BaseAcceptInvite';
import {FLOW_META_KEY, I18N_KEY, THUNDERID_KEY} from '../../../keys';
import {translate} from '../../helpers/managementContext';

const provide: Record<symbol, unknown> = {
  [THUNDERID_KEY as symbol]: {
    getStorageManager: () => null,
    isInitialized: ref(true),
    isLoading: ref(false),
    vendor: 'thunderid',
  },
  [FLOW_META_KEY as symbol]: {meta: ref(null)},
  [I18N_KEY as symbol]: {currentLanguage: ref('en-US'), t: translate},
};

describe('BaseAcceptInvite link states', () => {
  it('says it is checking the link, without calling it an invite, while the link is validated', async () => {
    const wrapper = mount(BaseAcceptInvite, {
      global: {provide},
      props: {flowId: 'flow-1', inviteToken: 'token-1', onSubmit: vi.fn(() => new Promise<never>(() => undefined))},
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Checking your link...');
    expect(wrapper.text()).not.toMatch(/invite/i);
  });

  it('says a link that cannot be used is invalid or expired, and offers sign-in', async () => {
    const onError = vi.fn();
    const onGoToSignIn = vi.fn();
    const wrapper = mount(BaseAcceptInvite, {
      global: {provide},
      props: {flowId: 'flow-1', onError, onGoToSignIn, onSubmit: vi.fn()},
    });
    await flushPromises();

    expect(wrapper.text()).toContain("This link can't be used");
    expect(wrapper.text()).toContain('It is invalid or has expired. Ask for a new one.');
    expect(wrapper.text()).not.toMatch(/invite/i);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({message: expect.stringContaining('inviteToken')}));
    await wrapper.get('button').trigger('click');
    expect(onGoToSignIn).toHaveBeenCalledTimes(1);
  });
});
