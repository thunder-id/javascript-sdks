// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import {SelfFlows} from '../../api/account/getUsersMeMeta';
import resolveAttributeVerificationFlowHandle from '../resolveAttributeVerificationFlowHandle';

const SHIPPED_HANDLE = 'default-self-attribute-verification-flow';
const configured: SelfFlows = {attributeVerification: {handle: 'email-link-self-verification'}};

describe('resolveAttributeVerificationFlowHandle', (): void => {
  it('uses the handle the server names in /users/me/meta', (): void => {
    expect(resolveAttributeVerificationFlowHandle(undefined, configured)).toBe('email-link-self-verification');
  });

  it('uses the handle the app names over the server one', (): void => {
    expect(resolveAttributeVerificationFlowHandle('app-flow', configured)).toBe('app-flow');
    expect(resolveAttributeVerificationFlowHandle('app-flow', null)).toBe('app-flow');
  });

  it('falls back to the shipped handle when the server names none', (): void => {
    expect(resolveAttributeVerificationFlowHandle(undefined, {})).toBe(SHIPPED_HANDLE);
    expect(resolveAttributeVerificationFlowHandle(undefined, {attributeVerification: {handle: ''}})).toBe(
      SHIPPED_HANDLE,
    );
  });

  it('falls back to the shipped handle when the metadata was not read', (): void => {
    expect(resolveAttributeVerificationFlowHandle(undefined, null)).toBe(SHIPPED_HANDLE);
    expect(resolveAttributeVerificationFlowHandle(undefined, undefined)).toBe(SHIPPED_HANDLE);
  });

  it('ignores a handle that is not a string', (): void => {
    expect(
      resolveAttributeVerificationFlowHandle(undefined, {attributeVerification: {handle: 42}} as unknown as SelfFlows),
    ).toBe(SHIPPED_HANDLE);
  });

  it('treats an empty app handle as not given', (): void => {
    expect(resolveAttributeVerificationFlowHandle('', configured)).toBe('email-link-self-verification');
  });
});
