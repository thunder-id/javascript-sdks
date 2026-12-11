// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, it, Mock, vi} from 'vitest';
import getClient from '../../../getClient';
import getAccessToken from '../../getAccessToken';
import deleteMePasskeyAction from '../deleteMePasskeyAction';
import finishMePasskeyRegistrationAction from '../finishMePasskeyRegistrationAction';
import getMePasskeysAction from '../getMePasskeysAction';
import startMePasskeyRegistrationAction from '../startMePasskeyRegistrationAction';

vi.mock('../../../getClient', () => ({default: vi.fn()}));
vi.mock('../../getAccessToken', () => ({default: vi.fn()}));

const baseUrl = 'https://localhost:8090';
const credential = {
  authenticatorAttachment: 'platform',
  id: 'cred-1',
  rawId: 'cred-1',
  response: {attestationObject: 'att', clientDataJSON: 'cdj', transports: ['internal', 42]},
  type: 'public-key',
};

describe('passkey server actions', () => {
  const fetchMock: Mock = vi.fn();

  const respond = (body: unknown, status = 200): void => {
    fetchMock.mockResolvedValue({
      json: () => Promise.resolve(body),
      ok: status >= 200 && status < 300,
      status,
      statusText: '',
      text: () => Promise.resolve(body === undefined ? '' : JSON.stringify(body)),
    });
  };

  const sent = (): {body?: unknown; method?: string; token?: string; url: string} => {
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];

    return {
      body: init.body ? (JSON.parse(init.body as string) as unknown) : undefined,
      method: init.method,
      token: (init.headers as Record<string, string>)['Authorization'],
      url,
    };
  };

  const configure = (config: Record<string, unknown> = {baseUrl}): void => {
    (getClient as unknown as Mock).mockReturnValue({
      getConfiguration: vi.fn().mockResolvedValue(config),
      initialize: vi.fn(),
      isInitialized: true,
    });
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    configure();
    (getAccessToken as unknown as Mock).mockResolvedValue('session-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refuses without a session and sends nothing', async () => {
    (getAccessToken as unknown as Mock).mockResolvedValue(undefined);

    expect(await getMePasskeysAction()).toEqual({statusCode: 401, success: false});
    expect(await startMePasskeyRegistrationAction('example.com')).toEqual({statusCode: 401, success: false});
    expect(await finishMePasskeyRegistrationAction({credential, sessionToken: 't'})).toEqual({
      statusCode: 401,
      success: false,
    });
    expect(await deleteMePasskeyAction('pk-1')).toEqual({statusCode: 401, success: false});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists the passkeys with the session's token, keeping it on the server", async () => {
    respond({passkeys: [{id: 'pk-1', name: 'MacBook'}]});

    const result = await getMePasskeysAction();

    expect(sent()).toMatchObject({method: 'GET', token: 'Bearer session-token', url: `${baseUrl}/users/me/passkeys`});
    expect(result).toEqual({data: {passkeys: [{id: 'pk-1', name: 'MacBook'}]}, success: true});
  });

  it('sends requests to the usersMePasskeys endpoint override', async () => {
    configure({baseUrl, endpoints: {usersMePasskeys: 'https://rs.example.com/users/me/passkeys'}});
    respond({passkeys: []});

    await startMePasskeyRegistrationAction('example.com');

    expect(sent().url).toBe('https://rs.example.com/users/me/passkeys/register/start');
  });

  it('starts adding a passkey for the relying party it was given', async () => {
    respond({publicKeyCredentialCreationOptions: {challenge: 'c'}, sessionToken: 'reg-1'});

    const result = await startMePasskeyRegistrationAction('id.example.com');

    expect(sent()).toMatchObject({
      body: {relyingPartyId: 'id.example.com'},
      method: 'POST',
      url: `${baseUrl}/users/me/passkeys/register/start`,
    });
    expect(result).toMatchObject({data: {sessionToken: 'reg-1'}, success: true});
  });

  it.each([[''], ['https://example.com'], ['exa mple.com'], [42], [undefined]])(
    'refuses %j as a relying party ID, without a request',
    async (relyingPartyId: unknown) => {
      expect(await startMePasskeyRegistrationAction(relyingPartyId as string)).toEqual({
        statusCode: 400,
        success: false,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('saves the passkey with only its WebAuthn fields, the session token and the trimmed name', async () => {
    respond({id: 'pk-2', name: 'Phone'});

    const result = await finishMePasskeyRegistrationAction({
      credential: {...credential, extra: 'ignored'} as never,
      name: '  Phone ',
      sessionToken: 'reg-1',
    });

    expect(sent()).toMatchObject({method: 'POST', url: `${baseUrl}/users/me/passkeys/register/finish`});
    expect(sent().body).toEqual({
      name: 'Phone',
      publicKeyCredential: {
        authenticatorAttachment: 'platform',
        id: 'cred-1',
        rawId: 'cred-1',
        response: {attestationObject: 'att', clientDataJSON: 'cdj', transports: ['internal']},
        type: 'public-key',
      },
      sessionToken: 'reg-1',
    });
    expect(result).toEqual({data: {id: 'pk-2', name: 'Phone'}, success: true});
  });

  it('saves a passkey without a name when the user skipped naming it', async () => {
    respond({id: 'pk-3'});

    await finishMePasskeyRegistrationAction({credential, name: '', sessionToken: 'reg-1'});

    expect(sent().body).not.toHaveProperty('name');
  });

  it.each([
    [{credential: {...credential, id: ''}, sessionToken: 'reg-1'}],
    [{credential: {...credential, response: {clientDataJSON: 'cdj'}}, sessionToken: 'reg-1'}],
    [{credential, sessionToken: ''}],
    [{credential, name: 42, sessionToken: 'reg-1'}],
    [null],
  ])('refuses an incomplete registration %#, without a request', async (input: unknown) => {
    expect(await finishMePasskeyRegistrationAction(input as never)).toEqual({statusCode: 400, success: false});
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('removes the one passkey it was given, encoded', async () => {
    respond(undefined, 204);

    expect(await deleteMePasskeyAction('pk/1')).toMatchObject({success: true});
    expect(sent()).toMatchObject({
      method: 'DELETE',
      token: 'Bearer session-token',
      url: `${baseUrl}/users/me/passkeys/pk%2F1`,
    });
  });

  it.each([[''], ['  '], [42], [undefined]])(
    'refuses %j as a passkey identifier, without a request',
    async (passkeyId: unknown) => {
      expect(await deleteMePasskeyAction(passkeyId as string)).toEqual({statusCode: 400, success: false});
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("returns the server's error code with the status, without the server's message", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      text: () =>
        Promise.resolve(JSON.stringify({code: 'PSK-1016', message: {defaultValue: 'Name too long for passkey'}})),
    });

    const result = await finishMePasskeyRegistrationAction({credential, name: 'x', sessionToken: 'reg-1'});

    expect(result).toMatchObject({serverCode: 'PSK-1016', statusCode: 400, success: false});
    expect(JSON.stringify(result)).not.toContain('Name too long');
  });
});
