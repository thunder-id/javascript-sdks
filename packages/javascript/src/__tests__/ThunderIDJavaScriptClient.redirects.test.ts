// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {createServer, IncomingMessage, Server, ServerResponse} from 'node:http';
import {AddressInfo} from 'node:net';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {DefaultCrypto} from '../DefaultCrypto';
import type {Storage} from '../models/store';
import ThunderIDJavaScriptClient from '../ThunderIDJavaScriptClient';

class MemoryStore implements Storage {
  private store = new Map<string, string>();

  async getData(key: string): Promise<string> {
    return this.store.get(key) ?? null!;
  }

  async setData(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }

  async removeData(key: string): Promise<void> {
    this.store.delete(key);
  }
}

interface TestServer {
  requests: IncomingMessage[];
  server: Server;
  url: string;
}

const startServer = async (respond: (res: ServerResponse) => void): Promise<TestServer> => {
  const requests: IncomingMessage[] = [];
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    requests.push(req);
    req.resume();
    respond(res);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  return {requests, server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`};
};

// These requests carry the client secret, a token or a code, so a redirect must not take them to another host.
describe('ThunderIDJavaScriptClient OAuth requests that are answered with a redirect', () => {
  const SESSION = 'session-1';
  let client: any;
  let other: TestServer;
  let redirecting: TestServer;

  beforeEach(async () => {
    other = await startServer((res) => {
      res.setHeader('content-type', 'application/json');
      res.end('{}');
    });
    // 307 keeps the method and the body.
    redirecting = await startServer((res) => {
      res.writeHead(307, {location: `${other.url}/collect`}).end();
    });

    client = new ThunderIDJavaScriptClient(new MemoryStore(), new DefaultCrypto());
    await client.initialize({
      afterSignInUrl: 'https://app.example.com/callback',
      baseUrl: redirecting.url,
      clientId: 'test-client',
      clientSecret: 'test-secret',
    });
    await client.storageManager.setOIDCProviderMetaData({
      authorization_endpoint: `${redirecting.url}/oauth2/authorize`,
      backchannel_authentication_endpoint: `${redirecting.url}/oauth2/bc-authorize`,
      device_authorization_endpoint: `${redirecting.url}/oauth2/device-authorize`,
      introspection_endpoint: `${redirecting.url}/oauth2/introspect`,
      issuer: redirecting.url,
      pushed_authorization_request_endpoint: `${redirecting.url}/oauth2/par`,
      revocation_endpoint: `${redirecting.url}/oauth2/revoke`,
      token_endpoint: `${redirecting.url}/oauth2/token`,
    });
    await client.storageManager.setTemporaryDataParameter('op_config_initiated', true);
    await client.storageManager.setSessionData(
      {access_token: 'access-token', device_secret: 'device-secret', refresh_token: 'refresh-token'},
      SESSION,
    );
  });

  afterEach(() => {
    [other, redirecting].forEach(({server}) => server.close());
  });

  const requests: [string, () => Promise<unknown>][] = [
    [
      'the code exchange',
      async () => {
        const state: string = new URL(await client.getSignInUrl({}, SESSION)).searchParams.get('state') ?? '';

        return client.requestAccessToken('code-1', state, SESSION);
      },
    ],
    ['a refresh', () => client.refreshAccessToken(SESSION)],
    ['a revocation', () => client.requestAccessTokenRevocation(SESSION)],
    ['the client credentials grant', () => client.requestClientCredentialsToken()],
    [
      'a custom grant',
      () =>
        client.exchangeToken(
          {attachToken: true, data: {grant_type: 'custom'}, id: 'g', returnsSession: false},
          SESSION,
        ),
    ],
    [
      'a pushed authorization request',
      () => client.pushAuthorizationRequest(new URLSearchParams({client_id: 'test-client'})),
    ],
    ['a CIBA request', () => client.initiateCIBA({loginHint: 'alice', scope: 'openid'})],
    ['CIBA polling', () => client.pollCIBA('request-1', 0)],
    ['a device authorization request', () => client.startDeviceAuthorization()],
    ['device authorization polling', () => client.pollDeviceAuthorization('device-code', 0)],
    ['a token introspection', () => client.introspectToken('access-token')],
  ];

  it.each(requests)('does not follow it for %s', async (_name, send) => {
    await expect(send()).rejects.toThrow();

    expect(redirecting.requests).toHaveLength(1);
    expect(other.requests).toHaveLength(0);
  });

  it('does not follow it for a device secret exchange', async () => {
    await client.switchOrganizationUnitWithDeviceSecret('ou-1', SESSION).catch((): undefined => undefined);

    expect(redirecting.requests).toHaveLength(1);
    expect(other.requests).toHaveLength(0);
  });
});
