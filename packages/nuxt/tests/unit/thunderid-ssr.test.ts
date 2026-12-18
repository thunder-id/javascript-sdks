// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, sort-keys, @typescript-eslint/explicit-function-return-type */

import {getCookie, getRequestURL} from 'h3';
import {describe, it, expect, vi, beforeAll, beforeEach} from 'vitest';

// ── Imports (must come after vi.mock declarations) ───────────────────────────

import {verifySessionToken} from '../../src/runtime/server/utils/session';
import {useRuntimeConfig} from '#imports';
// Side-effect import triggers defineNitroPlugin, capturing the factory
import '../../src/runtime/server/plugins/thunderid-ssr';

// ── vi.hoisted — objects that need to be accessible inside vi.mock factories ──
// (vi.hoisted runs before any mock factory or import, avoiding TDZ issues)

const captured = vi.hoisted(() => ({
  pluginFactory: undefined as ((nitro: any) => void) | undefined,
}));

const mockClient = vi.hoisted(() => ({
  isInitialized: false as boolean,
  initialize: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
  getUser: vi.fn<(sessionId: string) => Promise<any>>().mockResolvedValue({sub: 'user-123', email: 'test@example.com'}),
  getUserProfile: vi.fn<(sessionId: string) => Promise<any>>().mockResolvedValue({
    profile: {sub: 'user-123', email: 'test@example.com'},
    flattenedProfile: {email: 'test@example.com'},
  }),
  getUserMeta: vi.fn<(sessionId: string) => Promise<any>>().mockResolvedValue({
    flows: {attributeVerification: {handle: 'email-link-self-verification'}},
    schema: {email: {displayName: 'Email', type: 'string'}},
  }),
  getDecodedIdToken: vi.fn<(sessionId: string) => Promise<any>>().mockResolvedValue({sub: 'user-123'}),
}));

// ── Module mocks ──────────────────────────────────────────────────────────────

vi.mock('nitropack/runtime', () => ({
  defineNitroPlugin: (factory: (nitro: any) => void) => {
    captured.pluginFactory = factory;
    return factory;
  },
}));

vi.mock('h3', () => ({
  getCookie: vi.fn(),
  getRequestURL: vi.fn(),
}));

vi.mock('#imports', () => ({
  useRuntimeConfig: vi.fn(() => ({
    public: {thunderid: {baseUrl: 'https://localhost:8090', preferences: undefined}},
  })),
}));

vi.mock('../../src/runtime/server/ThunderIDNuxtClient', () => ({
  default: {
    getInstance: () => mockClient,
  },
}));

vi.mock('../../src/runtime/server/utils/session', () => ({
  verifySessionToken: vi.fn(),
  getSessionCookieName: vi.fn(() => 'thunderid-session'),
}));

vi.mock('../../src/runtime/utils/log', () => ({
  createLogger: vi.fn(() => ({
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
  })),
}));

// augments.d.ts is a pure declaration file — no runtime exports needed
vi.mock('../../src/runtime/types/augments.d', () => ({}));

// ── Constants ─────────────────────────────────────────────────────────────────

const MOCK_SESSION = {
  sessionId: 'test-session-id',
  sub: 'user-123',
  accessToken: 'test-access-token',
  scopes: 'openid profile',
  iat: Math.floor(Date.now() / 1000),
  exp: Math.floor(Date.now() / 1000) + 3600,
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('thunderid-ssr Nitro plugin', () => {
  let requestHandler: ((event: any) => Promise<void>) | undefined;

  beforeAll(() => {
    // Invoke the captured plugin factory with a minimal nitro mock so the
    // 'request' hook handler is registered and available for all tests.
    const mockNitro = {
      hooks: {
        hook: vi.fn((eventName: string, handler: any) => {
          if (eventName === 'request') {
            requestHandler = handler;
          }
        }),
      },
    };
    captured.pluginFactory!(mockNitro);
  });

  beforeEach(() => {
    vi.clearAllMocks();

    // Mark the client as already initialized so the initialization guard in
    // the plugin is skipped; tests focus on SSR data-resolution behavior.
    mockClient.isInitialized = true;
    mockClient.initialize.mockResolvedValue(undefined);
    mockClient.getUser.mockResolvedValue({sub: 'user-123', email: 'test@example.com'});
    mockClient.getUserProfile.mockResolvedValue({
      profile: {sub: 'user-123', email: 'test@example.com'},
      flattenedProfile: {email: 'test@example.com'},
    });
    mockClient.getUserMeta.mockResolvedValue({
      flows: {attributeVerification: {handle: 'email-link-self-verification'}},
      schema: {email: {displayName: 'Email', type: 'string'}},
    });
    mockClient.getDecodedIdToken.mockResolvedValue({sub: 'user-123'});

    // Default: no session cookie, root path
    vi.mocked(getCookie).mockReturnValue(undefined);
    vi.mocked(getRequestURL).mockReturnValue(new URL('http://localhost:3000/'));

    // Default runtime config — all preferences enabled (undefined = default true).
    vi.mocked(useRuntimeConfig).mockReturnValue({
      public: {
        thunderid: {baseUrl: 'https://localhost:8090', clientId: 'test-client-id', preferences: undefined},
      },
    } as any);

    // Default session verification — returns the mock session
    vi.mocked(verifySessionToken).mockResolvedValue(MOCK_SESSION as any);
  });

  /** Helper: set up event mocks and call the request handler. */
  async function callHandler(path = '/', cookieValue?: string | null): Promise<any> {
    vi.mocked(getCookie).mockReturnValue(cookieValue ?? undefined);
    vi.mocked(getRequestURL).mockReturnValue(new URL(`http://localhost:3000${path}`));
    // event.path is read by the plugin for its early-return path filter.
    const event: any = {context: {}, path};
    await requestHandler!(event);
    return event;
  }

  // ── Early-exit paths ────────────────────────────────────────────────────

  it('returns early for /api/ paths without setting thunderid context', async () => {
    const event = await callHandler('/api/auth/session');
    expect(event.context.thunderid).toBeUndefined();
  });

  it('returns early for /_nuxt/ internal paths', async () => {
    const event = await callHandler('/_nuxt/chunks/some-file.js');
    expect(event.context.thunderid).toBeUndefined();
  });

  it('returns early for /__nuxt_ prefixed paths', async () => {
    const event = await callHandler('/__nuxt_error');
    expect(event.context.thunderid).toBeUndefined();
  });

  // ── Unauthenticated paths ────────────────────────────────────────────────

  it('sets isSignedIn:false when no session cookie is present', async () => {
    const event = await callHandler('/');
    expect(event.context.thunderid).toEqual({flowMeta: null, isSignedIn: false, session: null});
  });

  it('sets isSignedIn:false when session token verification fails', async () => {
    vi.mocked(verifySessionToken).mockRejectedValueOnce(new Error('invalid token'));
    const event = await callHandler('/', 'bad-token-value');
    expect(event.context.thunderid).toEqual({flowMeta: null, isSignedIn: false, session: null});
  });

  // ── Authenticated — full SSR data ────────────────────────────────────────

  it('populates full SSR data on a valid session with default preferences', async () => {
    const event = await callHandler('/', 'valid-cookie');

    expect(event.context.thunderid.isSignedIn).toBe(true);
    const {ssr} = event.context.thunderid;
    expect(ssr).toBeDefined();
    expect(ssr.isSignedIn).toBe(true);
    expect(ssr.session).toEqual(MOCK_SESSION);
    expect(ssr.user).toEqual({sub: 'user-123', email: 'test@example.com'});
    expect(ssr.userProfile).toBeDefined();
  });

  it('calls all client methods with the correct session ID', async () => {
    await callHandler('/', 'valid-cookie');

    expect(mockClient.getUser).toHaveBeenCalledWith(MOCK_SESSION.sessionId);
    expect(mockClient.getUserProfile).toHaveBeenCalledWith(MOCK_SESSION.sessionId);
  });

  it('writes legacy __thunderidAuth to event context for backwards compatibility', async () => {
    const event = await callHandler('/', 'valid-cookie');

    expect(event.context.__thunderidAuth).toBeDefined();
    expect(event.context.__thunderidAuth.isSignedIn).toBe(true);
    expect(event.context.__thunderidAuth.user).toEqual({sub: 'user-123', email: 'test@example.com'});
  });

  // ── Preference gating ────────────────────────────────────────────────────

  it('skips getUserProfile when preferences.user.fetchUserProfile is false', async () => {
    vi.mocked(useRuntimeConfig).mockReturnValue({
      public: {
        thunderid: {
          baseUrl: 'https://localhost:8090',
          preferences: {user: {fetchUserProfile: false}},
        },
      },
    } as any);

    const event = await callHandler('/', 'valid-cookie');

    expect(mockClient.getUserProfile).not.toHaveBeenCalled();
    expect(event.context.thunderid.ssr.userProfile).toBeNull();
  });

  // ── Non-fatal partial failures ────────────────────────────────────────────

  it('still writes SSR data when getUserProfile throws (non-fatal)', async () => {
    mockClient.getUserProfile.mockRejectedValueOnce(new Error('profile error'));

    const event = await callHandler('/', 'valid-cookie');

    expect(event.context.thunderid.ssr).toBeDefined();
    expect(event.context.thunderid.ssr.isSignedIn).toBe(true);
    expect(event.context.thunderid.ssr.userProfile).toBeNull();
    // user fetch ran independently and should succeed
    expect(event.context.thunderid.ssr.user).toEqual({sub: 'user-123', email: 'test@example.com'});
  });

  // ── /users/me/meta: schema and self-service flow handles ─────────────────

  it('reads the user schema and the self-service flow handles from one /users/me/meta request', async () => {
    const event = await callHandler('/', 'valid-cookie');

    expect(mockClient.getUserMeta).toHaveBeenCalledTimes(1);
    expect(mockClient.getUserMeta).toHaveBeenCalledWith(MOCK_SESSION.sessionId);
    expect(event.context.thunderid.ssr.userSchema).toEqual({email: {displayName: 'Email', type: 'string'}});
    expect(event.context.thunderid.ssr.selfFlows).toEqual({
      attributeVerification: {handle: 'email-link-self-verification'},
    });
  });

  it('leaves the self-service flow handles unset when /users/me/meta names none', async () => {
    mockClient.getUserMeta.mockResolvedValueOnce({schema: {email: {type: 'email'}}});

    const event = await callHandler('/', 'valid-cookie');

    expect(event.context.thunderid.ssr.userSchema).toEqual({email: {type: 'email'}});
    expect(event.context.thunderid.ssr.selfFlows).toBeNull();
  });

  it('still writes SSR data, without schema or flow handles, when /users/me/meta fails', async () => {
    mockClient.getUserMeta.mockRejectedValueOnce(new Error('meta error'));

    const event = await callHandler('/', 'valid-cookie');

    expect(event.context.thunderid.ssr.isSignedIn).toBe(true);
    expect(event.context.thunderid.ssr.userSchema).toBeNull();
    expect(event.context.thunderid.ssr.selfFlows).toBeNull();
  });

  it('skips /users/me/meta when preferences.user.fetchUserProfile is false', async () => {
    vi.mocked(useRuntimeConfig).mockReturnValue({
      public: {thunderid: {baseUrl: 'https://localhost:8090', preferences: {user: {fetchUserProfile: false}}}},
    } as any);

    const event = await callHandler('/', 'valid-cookie');

    expect(mockClient.getUserMeta).not.toHaveBeenCalled();
    expect(event.context.thunderid.ssr.selfFlows).toBeNull();
  });

  // ── Org-scoped base URL resolution ────────────────────────────────────────

  it('sets resolvedBaseUrl to baseUrl/o when session has organizationId', async () => {
    vi.mocked(verifySessionToken).mockResolvedValueOnce({
      ...MOCK_SESSION,
      organizationId: 'org-123',
    } as any);

    const event = await callHandler('/', 'valid-cookie');

    expect(event.context.thunderid.ssr.resolvedBaseUrl).toBe('https://localhost:8090/o');
  });

  it('uses plain baseUrl when session has no organizationId and ID token has no user_org', async () => {
    mockClient.getDecodedIdToken.mockResolvedValueOnce({sub: 'user-123'});
    // MOCK_SESSION has no organizationId

    const event = await callHandler('/', 'valid-cookie');

    expect(event.context.thunderid.ssr.resolvedBaseUrl).toBe('https://localhost:8090');
  });

  it('sets resolvedBaseUrl to baseUrl/o when ID token contains user_org claim', async () => {
    mockClient.getDecodedIdToken.mockResolvedValueOnce({sub: 'user-123', user_org: 'org-from-token'});

    const event = await callHandler('/', 'valid-cookie');

    expect(event.context.thunderid.ssr.resolvedBaseUrl).toBe('https://localhost:8090/o');
  });

  // ── Client initialization ───────────────────────────────────────────────
  // The server matches post_logout_redirect_uri exactly against the registered URIs, so the
  // after sign-out URL the client sends must be absolute, as the callback URL already is.

  describe('afterSignOutUrl passed to the client', () => {
    const initializeWith = async (afterSignOutUrl?: string): Promise<Record<string, unknown>> => {
      mockClient.isInitialized = false;
      vi.mocked(useRuntimeConfig).mockReturnValue({
        public: {thunderid: {afterSignOutUrl, baseUrl: 'https://localhost:8090', clientId: 'test-client-id'}},
      } as any);

      await callHandler('/');

      return (mockClient.initialize.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    };

    it('resolves the default against the request origin', async () => {
      expect((await initializeWith(undefined)).afterSignOutUrl).toBe('http://localhost:3000/');
    });

    it('resolves a relative URL against the request origin', async () => {
      expect((await initializeWith('/signed-out')).afterSignOutUrl).toBe('http://localhost:3000/signed-out');
    });

    it('keeps an absolute URL as configured', async () => {
      expect((await initializeWith('https://app.example.com/bye')).afterSignOutUrl).toBe('https://app.example.com/bye');
    });
  });
});
