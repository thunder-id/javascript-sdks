// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {flushPromises, mount} from '@vue/test-utils';
import {describe, expect, it, vi} from 'vitest';
import {ref} from 'vue';
import BaseAcceptInvite from '../../../components/auth/accept-invite/BaseAcceptInvite';
import {FLOW_META_KEY, I18N_KEY, THUNDERID_KEY} from '../../../keys';
import {initiateOAuthRedirect} from '../../../utils/oauth';
import {translate} from '../../helpers/managementContext';

vi.mock('../../../utils/oauth', () => ({initiateOAuthRedirect: vi.fn()}));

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

  it('follows a redirect the link check answers with, still checking the link', async () => {
    const redirectURL = 'https://idp.example.com/authorize?state=s-1';
    const wrapper = mount(BaseAcceptInvite, {
      global: {provide},
      props: {
        flowId: 'flow-1',
        inviteToken: 'token-1',
        onSubmit: vi.fn().mockResolvedValue({
          data: {redirectURL},
          flowId: 'flow-1',
          flowStatus: 'INCOMPLETE',
          type: 'REDIRECTION',
        }),
      },
    });
    await flushPromises();

    expect(initiateOAuthRedirect).toHaveBeenCalledWith(redirectURL, 'thunderid');
    expect(wrapper.text()).toContain('Checking your link...');
  });

  it('says the link cannot be used when the redirect cannot start', async () => {
    vi.mocked(initiateOAuthRedirect).mockImplementationOnce(() => {
      throw new TypeError('Invalid URL');
    });
    const wrapper = mount(BaseAcceptInvite, {
      global: {provide},
      props: {
        flowId: 'flow-1',
        inviteToken: 'token-1',
        onError: vi.fn(),
        onSubmit: vi.fn().mockResolvedValue({
          data: {redirectURL: 'not-a-url'},
          flowId: 'flow-1',
          flowStatus: 'INCOMPLETE',
          type: 'REDIRECTION',
        }),
      },
    });
    await flushPromises();

    expect(wrapper.text()).toContain("This link can't be used");
  });

  it('continues the flow on the return from the identity provider, instead of calling the link invalid', async () => {
    window.history.replaceState({}, '', '/invite?code=code-1&state=server-state');
    sessionStorage.setItem('thunderid_flow_id', 'flow-1');
    const onSubmit = vi
      .fn()
      .mockResolvedValue({data: {components: []}, flowId: 'flow-1', flowStatus: 'INCOMPLETE', type: 'VIEW'});
    const wrapper = mount(BaseAcceptInvite, {global: {provide}, props: {onError: vi.fn(), onSubmit}});
    await flushPromises();

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({flowId: 'flow-1', inputs: {code: 'code-1', state: 'server-state'}}),
    );
    expect(wrapper.text()).not.toContain("This link can't be used");
    expect(wrapper.text()).not.toContain('Checking your link...');

    sessionStorage.removeItem('thunderid_flow_id');
    window.history.replaceState({}, '', '/');
  });
});
