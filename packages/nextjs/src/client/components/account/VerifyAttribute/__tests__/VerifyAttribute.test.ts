// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {SelfFlows} from '@thunderid/node';
import {ReactElement} from 'react';
import {describe, expect, it, Mock, vi} from 'vitest';

const BaseVerifyAttribute: () => null = () => null;
const revalidateProfile: Mock = vi.fn().mockResolvedValue(undefined);
const user: {selfFlows: SelfFlows | null} = {selfFlows: null};

vi.mock('react', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  // Lets the component run outside a renderer; it only memoises callbacks.
  useCallback: <T>(callback: T): T => callback,
}));

vi.mock('@thunderid/react', () => ({
  BaseVerifyAttribute,
  useUser: () => ({revalidateProfile, selfFlows: user.selfFlows, userSchema: {email: {type: 'email'}}}),
}));

vi.mock('../../../../contexts/ThunderID/useThunderID', () => ({
  default: () => ({isLoading: false}),
}));

const executeSelfFlowAction: Mock = vi.fn();

vi.mock('../../../../../server/actions/auth/executeSelfFlowAction', () => ({
  default: (...args: unknown[]): unknown => executeSelfFlowAction(...args) as unknown,
}));

const {default: VerifyAttribute} = await import('../VerifyAttribute');

describe('VerifyAttribute', () => {
  it('refuses an attribute the schema does not mark verifiable without calling the server', async () => {
    const element: ReactElement<Record<string, (...args: unknown[]) => Promise<unknown>>> = VerifyAttribute({
      attribute: 'given_name',
    }) as ReactElement<Record<string, (...args: unknown[]) => Promise<unknown>>>;

    await expect(element.props['onInitialize']()).rejects.toMatchObject({
      code: 'VerifyAttribute-handleInitialize-RuntimeError-001',
    });
    expect(executeSelfFlowAction).not.toHaveBeenCalled();
  });
});

describe('VerifyAttribute flow handle', () => {
  const startedHandle = async (props: Record<string, unknown>): Promise<unknown> => {
    executeSelfFlowAction.mockReset().mockResolvedValue({
      data: {executionId: 'exec-1', flowStatus: 'INCOMPLETE'},
      success: true,
    });
    const element: ReactElement<Record<string, (...args: unknown[]) => Promise<unknown>>> = VerifyAttribute({
      attribute: 'email',
      ...props,
    }) as ReactElement<Record<string, (...args: unknown[]) => Promise<unknown>>>;

    await element.props['onInitialize']();

    expect(executeSelfFlowAction).toHaveBeenCalledTimes(1);
    return (executeSelfFlowAction.mock.calls[0][0] as {handle: string}).handle;
  };

  it('starts the flow the server names in /users/me/meta when the app names none', async () => {
    user.selfFlows = {attributeVerification: {handle: 'email-link-self-verification'}};

    expect(await startedHandle({})).toBe('email-link-self-verification');
  });

  it('starts the flow the app names over the one the server names', async () => {
    user.selfFlows = {attributeVerification: {handle: 'email-link-self-verification'}};

    expect(await startedHandle({flowHandle: 'email-link-verification'})).toBe('email-link-verification');
  });

  it('starts the shipped flow when the server names none', async () => {
    user.selfFlows = null;

    expect(await startedHandle({})).toBe('default-self-attribute-verification-flow');
  });
});

describe('VerifyAttribute custom render', () => {
  it('hands its children render function to BaseVerifyAttribute and keeps the profile re-read on completion', async () => {
    const custom: Mock = vi.fn();
    const onComplete: Mock = vi.fn();
    const element: ReactElement<Record<string, (...args: unknown[]) => unknown>> = VerifyAttribute({
      attribute: 'email',
      children: custom,
      onComplete,
    }) as ReactElement<Record<string, (...args: unknown[]) => unknown>>;

    expect(element.type).toBe(BaseVerifyAttribute);
    expect(element.props['children']).toBe(custom);

    element.props['onComplete']({executionId: 'exec-1', flowStatus: 'COMPLETE'});
    await Promise.resolve();

    expect(revalidateProfile).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith({executionId: 'exec-1', flowStatus: 'COMPLETE'});
  });
});
