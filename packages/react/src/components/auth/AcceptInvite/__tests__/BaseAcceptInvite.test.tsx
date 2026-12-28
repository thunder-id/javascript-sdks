// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {cleanup, fireEvent, render, waitFor} from '@testing-library/react';
import {CONSENT_ONE_TIME_KEY, CONSENT_VALIDITY_PERIOD_KEY, type ConsentDecisions} from '@thunderid/browser';
import {afterEach, describe, expect, it, vi} from 'vitest';
import I18nProvider from '../../../../contexts/I18n/I18nProvider';
import ThemeProvider from '../../../../contexts/Theme/ThemeProvider';
import ThunderIDContext, {ThunderIDContextProps} from '../../../../contexts/ThunderID/ThunderIDContext';
import {initiateOAuthRedirect} from '../../../../utils/oauth';
import Consent from '../../flow/Consent';
import BaseAcceptInvite, {type BaseAcceptInviteRenderProps} from '../BaseAcceptInvite';

vi.mock('../../../../utils/oauth', () => ({initiateOAuthRedirect: vi.fn()}));

const consentPrompt = [
  {
    essential: [],
    optional: [
      {
        detailType: 'payment_initiation',
        name: 'd-1',
        rows: [{as: 'number', label: 'Amount', modification: 'decrease', path: 'instructedAmount.amount', value: 35}],
        summary: 'Pay 35 EUR',
      },
    ],
    purposeId: 'authorization_details:app1',
    purposeName: 'authorization_details:app1',
    type: 'authorization_details',
  },
];

const allow = {eventType: 'SUBMIT', id: 'allow', type: 'ACTION', variant: 'PRIMARY'};
const deny = {eventType: 'SUBMIT', id: 'deny', type: 'ACTION', variant: 'SECONDARY'};

const consentStep = {
  data: {
    additionalData: {consentPrompt: JSON.stringify(consentPrompt)},
    meta: {components: [{id: 'consent', type: 'CONSENT'}, allow, deny]},
  },
  executionId: 'exec-1',
  flowStatus: 'INCOMPLETE',
  type: 'VIEW',
};

const thunderIDContext: ThunderIDContextProps = {
  getStorageManager: vi.fn(() => Promise.resolve(undefined)),
  isInitialized: true,
  meta: null,
  vendor: 'thunderid',
} as unknown as ThunderIDContextProps;

/**
 * Renders the accept invite flow on its consent step, with the SDK consent UI and an allow and a deny button
 * that submit through the container.
 */
const renderOnConsentStep = async (): Promise<{container: HTMLElement; onSubmit: ReturnType<typeof vi.fn>}> => {
  const onSubmit = vi.fn().mockResolvedValueOnce(consentStep).mockResolvedValueOnce(consentStep);
  const {container} = render(
    <ThunderIDContext.Provider value={thunderIDContext}>
      <I18nProvider>
        <ThemeProvider>
          <BaseAcceptInvite executionId="exec-1" inviteToken="token-1" onSubmit={onSubmit}>
            {({additionalData, handleInputChange, handleSubmit, values}: BaseAcceptInviteRenderProps) => (
              <>
                <Consent
                  consentData={additionalData['consentPrompt'] as string}
                  formValues={values}
                  onInputChange={handleInputChange}
                />
                <button type="button" id="allow" onClick={(): void => void handleSubmit(allow)}>
                  Allow
                </button>
                <button type="button" id="deny" onClick={(): void => void handleSubmit(deny)}>
                  Deny
                </button>
                <button
                  type="button"
                  id="choose-validity"
                  onClick={(): void => handleInputChange(CONSENT_VALIDITY_PERIOD_KEY, '3600')}
                >
                  Choose validity
                </button>
                <button
                  type="button"
                  id="choose-one-time"
                  onClick={(): void => {
                    handleInputChange(CONSENT_ONE_TIME_KEY, 'true');
                    handleInputChange(CONSENT_VALIDITY_PERIOD_KEY, '1');
                  }}
                >
                  Choose not to remember
                </button>
              </>
            )}
          </BaseAcceptInvite>
        </ThemeProvider>
      </I18nProvider>
    </ThunderIDContext.Provider>,
  );
  await waitFor(() =>
    expect(
      container.querySelector('#consent_modify_authorization_details\\:app1_d-1_instructedAmount\\.amount'),
    ).not.toBeNull(),
  );

  return {container, onSubmit};
};

const submittedInputs = (onSubmit: ReturnType<typeof vi.fn>): Record<string, string> =>
  (onSubmit.mock.calls[1][0] as {inputs: Record<string, string>}).inputs;

describe('BaseAcceptInvite consent decisions', () => {
  afterEach(() => {
    cleanup();
    sessionStorage.clear();
  });

  it('sends the values the user modified on an approved authorization detail', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.change(
      container.querySelector('#consent_modify_authorization_details\\:app1_d-1_instructedAmount\\.amount')!,
      {
        target: {value: '20'},
      },
    );
    fireEvent.click(container.querySelector('#allow')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const inputs: Record<string, string> = submittedInputs(onSubmit);
    const decisions: ConsentDecisions = JSON.parse(inputs['consent_decisions']) as ConsentDecisions;

    expect(decisions.approved).toBe(true);
    expect(decisions.purposes[0].elements).toEqual([
      {approved: true, modified: {'instructedAmount.amount': 20}, name: 'd-1'},
    ]);
    expect(Object.keys(inputs).filter((key: string) => key.startsWith('__consent_'))).toEqual([]);
  });

  it('sends the validity period the user chose and removes its form key', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.click(container.querySelector('#choose-validity')!);
    fireEvent.click(container.querySelector('#allow')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const inputs: Record<string, string> = submittedInputs(onSubmit);
    const decisions: ConsentDecisions = JSON.parse(inputs['consent_decisions']) as ConsentDecisions;

    expect(decisions.validityPeriod).toBe(3600);
    expect(Object.keys(inputs).filter((key: string) => key.startsWith('__consent_'))).toEqual([]);
  });

  it('sends the choice not to remember the decision and removes its form key', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.click(container.querySelector('#choose-one-time')!);
    fireEvent.click(container.querySelector('#allow')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const inputs: Record<string, string> = submittedInputs(onSubmit);
    const decisions: ConsentDecisions = JSON.parse(inputs['consent_decisions']) as ConsentDecisions;

    expect(decisions.oneTime).toBe(true);
    expect(decisions).not.toHaveProperty('validityPeriod');
    expect(Object.keys(inputs).filter((key: string) => key.startsWith('__consent_'))).toEqual([]);
  });

  it('does not mark a period the user chose as not remembered', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.click(container.querySelector('#choose-validity')!);
    fireEvent.click(container.querySelector('#allow')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const decisions: ConsentDecisions = JSON.parse(submittedInputs(onSubmit)['consent_decisions']) as ConsentDecisions;

    expect(decisions).not.toHaveProperty('oneTime');
  });

  it('sends no choice not to remember when the consent is denied', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.click(container.querySelector('#choose-one-time')!);
    fireEvent.click(container.querySelector('#deny')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const decisions: ConsentDecisions = JSON.parse(submittedInputs(onSubmit)['consent_decisions']) as ConsentDecisions;

    expect(decisions).not.toHaveProperty('oneTime');
  });

  it('sends no validity period when the consent is denied', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.click(container.querySelector('#choose-validity')!);
    fireEvent.click(container.querySelector('#deny')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const inputs: Record<string, string> = submittedInputs(onSubmit);
    const decisions: ConsentDecisions = JSON.parse(inputs['consent_decisions']) as ConsentDecisions;

    expect(decisions.approved).toBe(false);
    expect(decisions).not.toHaveProperty('validityPeriod');
    expect(Object.keys(inputs).filter((key: string) => key.startsWith('__consent_'))).toEqual([]);
  });

  it('sends no validity period when the user chose none', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.click(container.querySelector('#allow')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const decisions: ConsentDecisions = JSON.parse(submittedInputs(onSubmit)['consent_decisions']) as ConsentDecisions;

    expect(decisions).not.toHaveProperty('validityPeriod');
  });

  it('denies the detail without its modified values on the deny action', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.change(
      container.querySelector('#consent_modify_authorization_details\\:app1_d-1_instructedAmount\\.amount')!,
      {
        target: {value: '20'},
      },
    );
    fireEvent.click(container.querySelector('#deny')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const decisions: ConsentDecisions = JSON.parse(submittedInputs(onSubmit)['consent_decisions']) as ConsentDecisions;

    expect(decisions).toMatchObject({approved: false, reason: 'user_denied'});
    expect(decisions.purposes[0].elements).toEqual([{approved: false, name: 'd-1'}]);
  });

  it('sends nothing and stays on the step when approving with an invalid authorization detail field', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.change(
      container.querySelector('#consent_modify_authorization_details\\:app1_d-1_instructedAmount\\.amount')!,
      {
        target: {value: '50'},
      },
    );
    fireEvent.click(container.querySelector('#allow')!);
    await new Promise((resolve: (value: unknown) => void) => {
      setTimeout(resolve, 50);
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(
      container.querySelector('#consent_modify_authorization_details\\:app1_d-1_instructedAmount\\.amount'),
    ).not.toBeNull();
  });

  it('still submits a denial with an invalid authorization detail field', async () => {
    const {container, onSubmit} = await renderOnConsentStep();

    fireEvent.change(
      container.querySelector('#consent_modify_authorization_details\\:app1_d-1_instructedAmount\\.amount')!,
      {
        target: {value: '50'},
      },
    );
    fireEvent.click(container.querySelector('#deny')!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));

    const decisions: ConsentDecisions = JSON.parse(submittedInputs(onSubmit)['consent_decisions']) as ConsentDecisions;

    expect(decisions).toMatchObject({approved: false, reason: 'user_denied'});
    expect(decisions.purposes[0].elements).toEqual([{approved: false, name: 'd-1'}]);
  });
});

describe('BaseAcceptInvite link states', () => {
  afterEach(() => {
    cleanup();
  });

  const renderBuiltIn = (props: Partial<Parameters<typeof BaseAcceptInvite>[0]>): HTMLElement =>
    render(
      <ThunderIDContext.Provider value={thunderIDContext}>
        <I18nProvider>
          <ThemeProvider>
            <BaseAcceptInvite onSubmit={vi.fn()} {...props} />
          </ThemeProvider>
        </I18nProvider>
      </ThunderIDContext.Provider>,
    ).container;

  it('says it is checking the link, without calling it an invite, while the link is validated', async () => {
    const container: HTMLElement = renderBuiltIn({
      executionId: 'exec-1',
      inviteToken: 'token-1',
      onSubmit: vi.fn(() => new Promise<never>(() => undefined)),
    });

    await waitFor(() => expect(container.textContent).toContain('Checking your link...'));
    expect(container.textContent).not.toMatch(/invite/i);
  });

  it('says a link that cannot be used is invalid or expired, and offers sign-in', async () => {
    const onError = vi.fn();
    const onGoToSignIn = vi.fn();
    const container: HTMLElement = renderBuiltIn({executionId: 'exec-1', onError, onGoToSignIn});

    await waitFor(() => expect(container.textContent).toContain("This link can't be used"));
    expect(container.textContent).toContain('It is invalid or has expired. Ask for a new one.');
    expect(container.textContent).not.toMatch(/invite/i);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({message: expect.stringContaining('inviteToken')}));

    const signIn: HTMLButtonElement | undefined = Array.from(container.querySelectorAll('button')).find(
      (button: HTMLButtonElement) => button.textContent === 'Sign In',
    );
    expect(signIn).toBeDefined();
    fireEvent.click(signIn!);
    expect(onGoToSignIn).toHaveBeenCalledTimes(1);
  });

  it('follows a redirect the link check answers with, still checking the link', async () => {
    const redirectURL = 'https://idp.example.com/authorize?state=s-1';
    const container: HTMLElement = renderBuiltIn({
      executionId: 'exec-1',
      inviteToken: 'token-1',
      onSubmit: vi.fn().mockResolvedValue({
        data: {redirectURL},
        executionId: 'exec-1',
        flowStatus: 'INCOMPLETE',
        type: 'REDIRECTION',
      }),
    });

    await waitFor(() => expect(initiateOAuthRedirect).toHaveBeenCalledWith(redirectURL, 'thunderid'));
    expect(container.textContent).toContain('Checking your link...');
  });

  it('says the link cannot be used when the redirect cannot start', async () => {
    vi.mocked(initiateOAuthRedirect).mockImplementationOnce(() => {
      throw new TypeError('Invalid URL');
    });
    const container: HTMLElement = renderBuiltIn({
      executionId: 'exec-1',
      inviteToken: 'token-1',
      onError: vi.fn(),
      onSubmit: vi.fn().mockResolvedValue({
        data: {redirectURL: 'not-a-url'},
        executionId: 'exec-1',
        flowStatus: 'INCOMPLETE',
        type: 'REDIRECTION',
      }),
    });

    await waitFor(() => expect(container.textContent).toContain("This link can't be used"));
  });

  it('stops checking the link when the return from the identity provider answers with a next step', async () => {
    window.history.replaceState({}, '', '/invite?code=code-1&state=server-state');
    sessionStorage.setItem('thunderid_execution_id', 'exec-1');
    const onSubmit = vi
      .fn()
      .mockResolvedValue({data: {components: []}, executionId: 'exec-1', flowStatus: 'INCOMPLETE', type: 'VIEW'});
    const container: HTMLElement = renderBuiltIn({onError: vi.fn(), onSubmit});

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    await waitFor(() => expect(container.textContent).not.toContain('Checking your link...'));
    expect(container.textContent).not.toContain("This link can't be used");

    sessionStorage.removeItem('thunderid_execution_id');
    window.history.replaceState({}, '', '/');
  });
});
