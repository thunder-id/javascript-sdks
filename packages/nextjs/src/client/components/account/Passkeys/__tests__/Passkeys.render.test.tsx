// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * @vitest-environment jsdom
 */

import {cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react';
import {BasePasskeysRenderProps, I18nProvider, ThemeProvider, ThunderIDContext} from '@thunderid/react';
import {ReactElement, ReactNode} from 'react';
import {Mock, afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

const handlePasskeyRegistration: Mock = vi.fn();

vi.mock('@thunderid/react', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  handlePasskeyRegistration: (...args: unknown[]): unknown => handlePasskeyRegistration(...args) as unknown,
  isWebAuthnSupported: (): boolean => true,
}));

vi.mock('../../../../contexts/ThunderID/useThunderID', () => ({default: () => ({preferences: {}})}));

const actions: Record<string, Mock> = {
  deleteMePasskeyAction: vi.fn(),
  finishMePasskeyRegistrationAction: vi.fn(),
  getMePasskeysAction: vi.fn(),
  startMePasskeyRegistrationAction: vi.fn(),
};

Object.keys(actions).forEach((name: string) => {
  vi.doMock(`../../../../../server/actions/account/${name}`, () => ({
    default: (...args: unknown[]): unknown => actions[name](...args) as unknown,
  }));
});

const {default: Passkeys} = await import('../Passkeys');

const CREDENTIAL = {id: 'cred-1', response: {attestationObject: 'att', clientDataJSON: 'cdj'}, type: 'public-key'};

const renderWithProviders = (node: ReactNode): ReturnType<typeof render> =>
  render(
    <ThunderIDContext.Provider value={{} as never}>
      <I18nProvider>
        <ThemeProvider>{node}</ThemeProvider>
      </I18nProvider>
    </ThunderIDContext.Provider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  actions['getMePasskeysAction']
    .mockResolvedValueOnce({data: {passkeys: []}, success: true})
    .mockResolvedValue({data: {passkeys: [{id: 'cred-1', name: 'Work laptop'}]}, success: true});
  actions['startMePasskeyRegistrationAction'].mockResolvedValue({
    data: {publicKeyCredentialCreationOptions: {challenge: 'c'}, sessionToken: 'reg-1'},
    success: true,
  });
  actions['finishMePasskeyRegistrationAction'].mockResolvedValue({
    data: {id: 'cred-1', name: 'Work laptop'},
    success: true,
  });
  handlePasskeyRegistration.mockResolvedValue(JSON.stringify(CREDENTIAL));
});

afterEach(() => {
  cleanup();
});

describe('Passkeys (Next.js) rendered', () => {
  it('adds a passkey through the built-in UI: add, name it once the device creates it, then save', async () => {
    const onAdd: Mock = vi.fn();

    renderWithProviders(<Passkeys relyingPartyId="example.com" onAdd={onAdd} />);

    fireEvent.click(await screen.findByRole('button', {name: 'Add a passkey'}));
    fireEvent.click(screen.getByRole('button', {name: 'Continue'}));

    expect(await screen.findByText('Passkey created')).toBeTruthy();
    expect(actions['startMePasskeyRegistrationAction']).toHaveBeenCalledWith('example.com');
    expect(actions['finishMePasskeyRegistrationAction']).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Passkey name'), {target: {value: '  Work laptop  '}});
    fireEvent.click(screen.getByRole('button', {name: 'Save'}));

    expect(await screen.findByText('Passkey added.')).toBeTruthy();
    expect(await screen.findByText('Work laptop')).toBeTruthy();
    expect(actions['finishMePasskeyRegistrationAction']).toHaveBeenCalledWith({
      credential: CREDENTIAL,
      name: 'Work laptop',
      sessionToken: 'reg-1',
    });
    expect(onAdd).toHaveBeenCalledWith({id: 'cred-1', name: 'Work laptop'});
  });

  it('hands a children render function the passkeys and actions, in place of the built-in UI', async () => {
    renderWithProviders(
      <Passkeys relyingPartyId="example.com">
        {({nameMaxLength, naming, onAdd, onSave, passkeys, getDisplayName}: BasePasskeysRenderProps): ReactElement => (
          <>
            <span>limit {nameMaxLength}</span>
            <ul>
              {passkeys.map((passkey) => (
                <li key={passkey.id}>{getDisplayName(passkey)}</li>
              ))}
            </ul>
            <button type="button" onClick={onAdd}>
              Create
            </button>
            {naming && (
              <button type="button" onClick={(): void => onSave?.('  Phone  ')}>
                Name it
              </button>
            )}
          </>
        )}
      </Passkeys>,
    );

    expect(await screen.findByText('limit 64')).toBeTruthy();
    expect(screen.queryByRole('heading', {name: 'Passkeys'})).toBeNull();

    fireEvent.click(screen.getByRole('button', {name: 'Create'}));
    fireEvent.click(await screen.findByRole('button', {name: 'Name it'}));

    await waitFor(() => expect(actions['finishMePasskeyRegistrationAction']).toHaveBeenCalledTimes(1));
    expect(actions['finishMePasskeyRegistrationAction']).toHaveBeenCalledWith({
      credential: CREDENTIAL,
      name: 'Phone',
      sessionToken: 'reg-1',
    });
    expect(await screen.findByText('Work laptop')).toBeTruthy();
  });
});
