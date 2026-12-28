// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {createServer, IncomingMessage, Server, ServerResponse} from 'node:http';
import {AddressInfo} from 'node:net';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import ThunderIDNextClient from '../ThunderIDNextClient';

vi.mock('../server/actions/getSessionId', () => ({default: vi.fn()}));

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

const respondJson = (res: ServerResponse): void => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({executionId: 'e-1', flowStatus: 'INCOMPLETE'}));
};

describe('ThunderIDNextClient outbound requests', () => {
  const newFlow = {applicationId: 'app-1', flowType: 'AUTHENTICATION'};
  let client: ThunderIDNextClient;
  let internal: TestServer;
  let identityServer: TestServer;
  let redirecting: TestServer;

  const configure = (baseUrl: string): void => {
    vi.spyOn(client, 'getStorageManager').mockReturnValue({
      getConfigData: () => Promise.resolve({baseUrl, flowSecret: 'configured-secret'}),
    });
  };

  beforeEach(async () => {
    internal = await startServer(respondJson);
    identityServer = await startServer(respondJson);
    // 307 keeps the method, the body and custom headers such as `Flow-Secret`.
    redirecting = await startServer((res) => {
      res.writeHead(307, {location: `${internal.url}/admin`}).end();
    });
    client = new ThunderIDNextClient();
    client.isInitialized = true;
    vi.spyOn(client, 'getAccessToken').mockResolvedValue('access-token');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    [internal, identityServer, redirecting].forEach(({server}) => server.close());
  });

  it('ignores a flow endpoint and Flow Secret passed to signIn', async () => {
    configure(identityServer.url);

    await client.signIn(newFlow, {flowSecret: 'other-secret', url: `${internal.url}/admin`}, 'session-1');

    expect(internal.requests).toHaveLength(0);
    expect(identityServer.requests).toHaveLength(1);
    expect(identityServer.requests[0].url).toBe('/flow/execute');
    expect(identityServer.requests[0].headers['flow-secret']).toBe('configured-secret');
  });

  it('does not follow a redirect of a sign-in step', async () => {
    configure(redirecting.url);

    await expect(client.signIn(newFlow, {}, 'session-1')).rejects.toThrow();

    expect(redirecting.requests).toHaveLength(1);
    expect(internal.requests).toHaveLength(0);
  });

  it('does not follow a redirect of a profile update', async () => {
    configure(redirecting.url);

    await expect(client.updateUserProfile({given_name: 'Ada'} as never, 'session-1')).rejects.toThrow();

    expect(redirecting.requests).toHaveLength(1);
    expect(internal.requests).toHaveLength(0);
  });

  it('does not follow a redirect of a credential update', async () => {
    configure(redirecting.url);

    await expect(client.updateUserCredentials({password: 'new-password'}, 'session-1')).rejects.toThrow();

    expect(redirecting.requests).toHaveLength(1);
    expect(internal.requests).toHaveLength(0);
  });
});
