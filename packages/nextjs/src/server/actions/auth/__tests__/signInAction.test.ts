// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ThunderIDAPIError} from '@thunderid/node';
import {cookies} from 'next/headers';
import {beforeEach, describe, expect, it, Mock, vi} from 'vitest';
import SessionManager from '../../../../utils/SessionManager';
import getClient from '../../../getClient';
import signInAction from '../signInAction';

vi.mock('next/headers', () => ({cookies: vi.fn()}));
vi.mock('../../../getClient', () => ({default: vi.fn()}));
vi.mock('../../../../utils/SessionManager', () => ({
  default: {
    createTempSession: vi.fn(),
    getSessionCookieName: vi.fn(),
    getTempSessionCookieName: vi.fn(),
    getTempSessionCookieOptions: vi.fn(),
  },
}));

describe('signInAction', () => {
  let client: {getAuthorizeRequestUrl: Mock; signIn: Mock};
  let cookieStore: {get: Mock; getAll: Mock; set: Mock};

  beforeEach(() => {
    vi.resetAllMocks();
    client = {
      getAuthorizeRequestUrl: vi.fn().mockResolvedValue('https://idp.example.com/oauth2/authorize'),
      signIn: vi.fn(),
    };
    (getClient as unknown as Mock).mockReturnValue(client);
    cookieStore = {get: vi.fn(), getAll: vi.fn(() => []), set: vi.fn()};
    (cookies as unknown as Mock).mockResolvedValue(cookieStore);
    (SessionManager.createTempSession as unknown as Mock).mockResolvedValue('temp-token');
  });

  it("returns the server's error envelope and status for a refused step", async () => {
    client.signIn.mockRejectedValue(
      new ThunderIDAPIError(JSON.stringify({code: 'FES-1004', message: 'Invalid request'}), 'FLOW', 'node', 400),
    );

    const result = await signInAction({executionId: 'e-1'}, {});

    expect(result).toMatchObject({serverError: {code: 'FES-1004'}, statusCode: 400, success: false});
  });

  it('returns only the message for any other failure', async () => {
    client.signIn.mockRejectedValue(new Error('offline'));

    const result = await signInAction({executionId: 'e-1'}, {});

    expect(result).toEqual({error: 'offline', success: false});
  });

  describe('a redirect sign-in', () => {
    it('starts a new session for a recent sign-in, and sends only max_age and prompt', async () => {
      (SessionManager.getTempSessionCookieName as unknown as Mock).mockReturnValue('temp');
      cookieStore['getAll'].mockReturnValue([{name: 'session', value: 'signed-in-token'}]);

      const result = await signInAction({login_hint: 'x', max_age: 180, prompt: 'login'}, {});

      expect(SessionManager.createTempSession).toHaveBeenCalledTimes(1);
      expect(cookieStore['set']).toHaveBeenCalledWith('temp', 'temp-token', undefined);
      const [params, sessionId] = client['getAuthorizeRequestUrl'].mock.calls[0];
      expect(params).toEqual({max_age: '180', prompt: 'login'});
      expect(sessionId).toBe((SessionManager.createTempSession as unknown as Mock).mock.calls[0][0]);
      expect(result).toEqual({data: {signInUrl: 'https://idp.example.com/oauth2/authorize'}, success: true});
    });

    it('starts the embedded flow for a payload that names the flow type', async () => {
      client['signIn'].mockResolvedValue({executionId: 'e-1', flowStatus: 'INCOMPLETE'});

      await signInAction({flowType: 'AUTHENTICATION'}, {});

      expect(client['signIn']).toHaveBeenCalled();
      expect(client['getAuthorizeRequestUrl']).not.toHaveBeenCalled();
    });
  });
});
