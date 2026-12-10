// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ThunderIDAPIError, UserQueryKeys} from '@thunderid/node';
import {ReactElement} from 'react';
import {beforeEach, describe, expect, it, Mock, vi} from 'vitest';

const BasePasskeys: () => null = () => null;

vi.mock('react', async (importOriginal: () => Promise<Record<string, unknown>>) => ({
  ...(await importOriginal()),
  // Lets the component run outside a renderer.
  useEffect: (): void => undefined,
  useMemo: <T>(factory: () => T): T => factory(),
  useState: <T>(initial: T): [T, Mock] => [initial, vi.fn()],
}));

interface Resource {
  data: unknown;
  error: Error | null;
  isLoading: boolean;
}

const resources: {key: unknown; load: () => unknown}[] = [];
const mutations: {invalidates: () => unknown; run: (variables: unknown) => Promise<unknown>}[] = [];
const mutateAsync: Mock = vi.fn();
const handlePasskeyRegistration: Mock = vi.fn();
const signalUnknownPasskey: Mock = vi.fn();
let resource: Resource = {data: undefined, error: null, isLoading: false};

vi.mock('@thunderid/react', () => ({
  BasePasskeys,
  handlePasskeyRegistration: (...args: unknown[]): unknown => handlePasskeyRegistration(...args) as unknown,
  isWebAuthnSupported: (): boolean => true,
  signalUnknownPasskey: (...args: unknown[]): unknown => signalUnknownPasskey(...args) as unknown,
  useResourceMutation: (run: (variables: unknown) => Promise<unknown>, invalidates: () => unknown) => {
    mutations.push({invalidates, run});

    return {error: null, isLoading: false, mutateAsync};
  },
  useResourceQuery: (key: unknown, load: () => unknown) => {
    resources.push({key, load});

    return resource;
  },
  useTranslation: () => ({t: (key: string): string => key}),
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

type Props = Record<string, (...args: unknown[]) => unknown> & Record<string, unknown>;

// The order the component declares its mutations in.
const CREATE = 0;
const SAVE = 1;
const REMOVE = 2;

beforeEach(() => {
  resources.length = 0;
  mutations.length = 0;
  resource = {data: undefined, error: null, isLoading: false};
  vi.clearAllMocks();
  actions['getMePasskeysAction'].mockResolvedValue({data: {passkeys: []}, success: true});
  actions['startMePasskeyRegistrationAction'].mockResolvedValue({
    data: {publicKeyCredentialCreationOptions: {challenge: 'c'}, sessionToken: 'reg-1'},
    success: true,
  });
  actions['finishMePasskeyRegistrationAction'].mockResolvedValue({data: {id: 'pk-2'}, success: true});
  actions['deleteMePasskeyAction'].mockResolvedValue({data: undefined, success: true});
  handlePasskeyRegistration.mockResolvedValue(JSON.stringify({id: 'cred-1', response: {}, type: 'public-key'}));
});

describe('Passkeys (Next.js)', () => {
  it('renders the React Base list with the passkeys read through the server action', async () => {
    resource = {data: {passkeys: [{id: 'pk-1', name: 'MacBook'}]}, error: null, isLoading: false};
    const element = Passkeys({}) as ReactElement<Props>;

    expect(element.type).toBe(BasePasskeys);
    expect(element.props['passkeys']).toEqual([{id: 'pk-1', name: 'MacBook'}]);
    // Unsupported until mounted, so the server and browser markup match.
    expect(element.props['supported']).toBe(false);
    expect(element.props['onAdd']).toBeTypeOf('function');
    expect(element.props['onRemove']).toBeTypeOf('function');
    expect(resources[0].key).toEqual([UserQueryKeys.MY_PASSKEYS]);

    await resources[0].load();
    expect(actions['getMePasskeysAction']).toHaveBeenCalledWith();
  });

  it('starts the registration on the server and runs the WebAuthn ceremony in the browser', async () => {
    void Passkeys({relyingPartyId: 'id.example.com'});

    const pending = await mutations[CREATE].run(undefined);

    expect(actions['startMePasskeyRegistrationAction']).toHaveBeenCalledWith('id.example.com');
    expect(handlePasskeyRegistration).toHaveBeenCalledWith(JSON.stringify({challenge: 'c'}));
    expect(pending).toEqual({credential: {id: 'cred-1', response: {}, type: 'public-key'}, sessionToken: 'reg-1'});
    expect(mutations[CREATE].invalidates()).toEqual([]);
  });

  it('saves the passkey through its server action and refreshes the list', async () => {
    void Passkeys({});
    const passkey = {credential: {id: 'cred-1'}, sessionToken: 'reg-1'};

    await mutations[SAVE].run({name: 'Phone', passkey});

    expect(actions['finishMePasskeyRegistrationAction']).toHaveBeenCalledWith({name: 'Phone', ...passkey});
    expect(mutations[SAVE].invalidates()).toEqual([[UserQueryKeys.MY_PASSKEYS]]);
  });

  it('removes a passkey through its server action, then tells the passkey provider', async () => {
    void Passkeys({relyingPartyId: 'id.example.com'});

    await mutations[REMOVE].run('pk-1');

    expect(actions['deleteMePasskeyAction']).toHaveBeenCalledWith('pk-1');
    expect(signalUnknownPasskey).toHaveBeenCalledWith('id.example.com', 'pk-1');
    expect(mutations[REMOVE].invalidates()).toEqual([[UserQueryKeys.MY_PASSKEYS]]);
  });

  it('does not tell the passkey provider when the server refuses the removal', async () => {
    actions['deleteMePasskeyAction'].mockResolvedValue({statusCode: 403, success: false});
    void Passkeys({});

    await expect(mutations[REMOVE].run('pk-1')).rejects.toMatchObject({statusCode: 403});
    expect(signalUnknownPasskey).not.toHaveBeenCalled();
  });

  it('translates a load refusal, using the message for the server error code', () => {
    resource = {
      data: undefined,
      error: new ThunderIDAPIError(JSON.stringify({code: 'SPK-1002'}), 'x', 'nextjs', 403),
      isLoading: false,
    };

    expect((Passkeys({}) as ReactElement<Props>).props['error']).toBe('user.passkeys.error.delegated');

    resource = {data: undefined, error: new Error('network'), isLoading: false};
    expect((Passkeys({}) as ReactElement<Props>).props['error']).toBe('user.passkeys.error.load');
  });
});
