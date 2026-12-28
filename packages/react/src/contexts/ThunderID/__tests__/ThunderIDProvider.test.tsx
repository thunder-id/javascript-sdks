// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {cleanup, render, screen, waitFor} from '@testing-library/react';
import {ThunderIDAPIError, ThunderIDRuntimeError, UsersMeMetaResponse} from '@thunderid/browser';
import {ReactElement, useEffect} from 'react';
import {Mock, afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {UserContextProps} from '../../User/UserContext';
import useUser from '../../User/useUser';
import ThunderIDProvider from '../ThunderIDProvider';
import useThunderID from '../useThunderID';

type Noop = Mock<() => void>;
type SignInHookHandler = () => Promise<void>;
type UserProfileResponse = Record<string, string>;

/**
 * Minimal stand-in for {@link ThunderIDReactClient}, covering only what {@link ThunderIDProvider}
 * calls during mount and session sync.
 */
interface MockClient {
  clearSession: Noop;
  exchangeToken: Noop;
  getAccessToken: Noop;
  getConfiguration: Mock<() => Promise<{afterSignInUrl: string; baseUrl: string}>>;
  getDecodedIdToken: Mock<() => Promise<Record<string, string>>>;
  getDiscoveryResponse: Mock<() => Promise<null>>;
  getIdToken: Noop;
  getStorageManager: Noop;
  /** Callbacks registered through `client.on(...)`, keyed by event name. */
  handlers: Record<string, SignInHookHandler>;
  initialize: Mock<() => Promise<boolean>>;
  isInitialized: Mock<() => Promise<boolean>>;
  isLoading: Mock<() => boolean>;
  isSignedIn: Mock<() => Promise<boolean>>;
  on: Mock<(event: string, callback: SignInHookHandler) => Promise<void>>;
  reInitialize: Noop;
  recover: Noop;
  request: Noop;
  requestAll: Noop;
  signIn: Mock<() => Promise<Record<string, string>>>;
  signInSilently: Noop;
  signOut: Noop;
  signUp: Noop;
  /** Mutable sign-in state the mocked `isSignedIn()` reports. */
  signedIn: boolean;
  startAutoRefreshToken: Mock<() => Promise<void>>;
}

interface Mocks {
  client: MockClient;
  configureEmotionNonce: Mock<(nonce?: string) => void>;
  getUsersMe: Mock<() => Promise<UserProfileResponse>>;
  getUsersMeMeta: Mock<() => Promise<UsersMeMetaResponse>>;
}

const mocks: Mocks = vi.hoisted(() => ({}) as Mocks);

vi.mock('../../../ThunderIDReactClient', () => ({
  default: vi.fn(function MockThunderIDReactClient(): MockClient {
    return mocks.client;
  }),
}));

vi.mock('../../../api/account/getUsersMe', () => ({
  default: (): Promise<UserProfileResponse> => mocks.getUsersMe(),
}));

vi.mock('../../../api/account/getUsersMeMeta', () => ({
  default: (): Promise<UsersMeMetaResponse> => mocks.getUsersMeMeta(),
}));

vi.mock('../../../styles/emotion', () => ({
  configureEmotionNonce: (nonce?: string): void => mocks.configureEmotionNonce(nonce),
}));

interface Deferred {
  promise: Promise<UserProfileResponse>;
  resolve: (value: UserProfileResponse) => void;
}

function createDeferred(): Deferred {
  let resolve!: (value: UserProfileResponse) => void;
  const promise: Promise<UserProfileResponse> = new Promise<UserProfileResponse>(
    (res: (value: UserProfileResponse) => void) => {
      resolve = res;
    },
  );

  return {promise, resolve};
}

function createMockClient(): MockClient {
  const handlers: Record<string, SignInHookHandler> = {};
  const client: MockClient = {
    clearSession: vi.fn(),
    exchangeToken: vi.fn(),
    getAccessToken: vi.fn(),
    getConfiguration: vi.fn(() =>
      Promise.resolve({afterSignInUrl: window.location.origin, baseUrl: 'https://localhost:8090'}),
    ),
    getDecodedIdToken: vi.fn(() => Promise.resolve({sub: 'user-1'})),
    getDiscoveryResponse: vi.fn(() => Promise.resolve(null)),
    getIdToken: vi.fn(),
    getStorageManager: vi.fn(),
    handlers,
    initialize: vi.fn(() => Promise.resolve(true)),
    isInitialized: vi.fn(() => Promise.resolve(true)),
    isLoading: vi.fn(() => false),
    isSignedIn: vi.fn(() => Promise.resolve(client.signedIn)),
    on: vi.fn((event: string, callback: SignInHookHandler) => {
      handlers[event] = callback;

      return Promise.resolve();
    }),
    reInitialize: vi.fn(),
    recover: vi.fn(),
    request: vi.fn(),
    requestAll: vi.fn(),
    signIn: vi.fn(() => Promise.resolve({sub: 'user-1'})),
    signInSilently: vi.fn(),
    signOut: vi.fn(),
    signUp: vi.fn(),
    signedIn: false,
    startAutoRefreshToken: vi.fn(() => Promise.resolve()),
  };

  return client;
}

function renderProvider(): void {
  render(
    <ThunderIDProvider baseUrl="https://localhost:8090" clientId="test-client" preferences={{resolveFromMeta: false}}>
      <div data-testid="child" />
    </ThunderIDProvider>,
  );
}

const settle = (ms = 250): Promise<void> =>
  new Promise((resolve: () => void) => {
    setTimeout(resolve, ms);
  });

beforeEach(() => {
  mocks.client = createMockClient();
  mocks.getUsersMe = vi.fn(() => Promise.resolve({sub: 'user-1', userName: 'alice'}));
  mocks.getUsersMeMeta = vi.fn(() => Promise.resolve({}));
  mocks.configureEmotionNonce = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ThunderIDProvider CSP nonce configuration', () => {
  it('configures the shared Emotion instance with cspNonce synchronously on first render', () => {
    render(
      <ThunderIDProvider
        baseUrl="https://localhost:8090"
        clientId="test-client"
        cspNonce="test-nonce"
        preferences={{resolveFromMeta: false}}
      >
        <div data-testid="child" />
      </ThunderIDProvider>,
    );

    // No `waitFor`/async flush here on purpose: configureEmotionNonce is called as the
    // first statement in the component's render body, so it must already have been
    // invoked with the right value by the time render() returns synchronously.
    expect(mocks.configureEmotionNonce).toHaveBeenCalledWith('test-nonce');
  });

  it('configures the shared Emotion instance with undefined when cspNonce is not provided', () => {
    renderProvider();

    expect(mocks.configureEmotionNonce).toHaveBeenCalledWith(undefined);
  });
});

describe('ThunderIDProvider mount bootstrap', () => {
  it('fetches the user profile exactly once when the user is already signed in', async () => {
    mocks.client.signedIn = true;

    renderProvider();

    await waitFor(() => expect(mocks.getUsersMe).toHaveBeenCalled());
    await settle();

    expect(mocks.getUsersMe).toHaveBeenCalledTimes(1);
  });

  it('schedules the auto refresh timer exactly once per mount', async () => {
    mocks.client.signedIn = true;

    renderProvider();

    await waitFor(() => expect(mocks.client.startAutoRefreshToken).toHaveBeenCalled());
    await settle();

    expect(mocks.client.startAutoRefreshToken).toHaveBeenCalledTimes(1);
  });

  it('attempts the silent refresh before deciding the user is not signed in', () => {
    // The access token expired while the refresh token is still valid: startAutoRefreshToken()
    // refreshes it, and the sign-in check that follows must observe the refreshed state.
    mocks.client.startAutoRefreshToken = vi.fn(() => {
      mocks.client.signedIn = true;

      return Promise.resolve();
    });

    renderProvider();

    return waitFor(() => expect(mocks.getUsersMe).toHaveBeenCalled())
      .then(() => settle())
      .then(() => {
        expect(mocks.client.startAutoRefreshToken).toHaveBeenCalledTimes(1);
        expect(mocks.getUsersMe).toHaveBeenCalledTimes(1);
      });
  });
});

describe('ThunderIDProvider updateSession single-flight', () => {
  it('coalesces concurrent session updates onto a single /users/me request', async () => {
    renderProvider();

    await waitFor(() => expect(mocks.client.handlers['sign-in']).toBeDefined());

    const gate: Deferred = createDeferred();

    mocks.getUsersMe = vi.fn(() => gate.promise);
    mocks.client.signedIn = true;

    const first: Promise<void> = mocks.client.handlers['sign-in']();
    const second: Promise<void> = mocks.client.handlers['sign-in']();

    await settle(50);
    expect(mocks.getUsersMe).toHaveBeenCalledTimes(1);

    gate.resolve({sub: 'user-1', userName: 'alice'});

    await Promise.all([first, second]);

    expect(mocks.getUsersMe).toHaveBeenCalledTimes(1);
  });

  it('re-fetches for a session update issued after the previous one settled', async () => {
    renderProvider();

    await waitFor(() => expect(mocks.client.handlers['sign-in']).toBeDefined());

    mocks.client.signedIn = true;

    await mocks.client.handlers['sign-in']();
    expect(mocks.getUsersMe).toHaveBeenCalledTimes(1);

    await mocks.client.handlers['sign-in']();
    expect(mocks.getUsersMe).toHaveBeenCalledTimes(2);
  });
});

describe('ThunderIDProvider in backend mode', () => {
  it('initializes the client with the backend as baseUrl and builds API requests on its proxy', async () => {
    function ReadBaseUrl(): ReactElement {
      return <div data-testid="base-url">{useThunderID().baseUrl}</div>;
    }

    render(
      <ThunderIDProvider
        baseUrl="https://app.example.com"
        clientId="test-client"
        endpoints={{backend: {proxy: '/gateway/api'}}}
        preferences={{resolveFromMeta: false}}
      >
        <ReadBaseUrl />
      </ThunderIDProvider>,
    );

    await waitFor(() => expect(mocks.client.initialize).toHaveBeenCalled());
    expect(mocks.client.initialize.mock.calls[0][0]).toMatchObject({baseUrl: 'https://app.example.com'});
    expect(screen.getByTestId('base-url').textContent).toBe('https://app.example.com/gateway/api');
  });
});

describe('ThunderIDProvider revalidateProfile', () => {
  let user: UserContextProps | null = null;

  const Probe = (): ReactElement => {
    const current: UserContextProps | null = useUser();

    useEffect(() => {
      user = current;
    });

    return <div data-testid="probe" />;
  };

  const renderWithProbe = (fetchUserProfile?: boolean): void => {
    render(
      <ThunderIDProvider
        baseUrl="https://localhost:8090"
        clientId="test-client"
        preferences={{resolveFromMeta: false, user: {fetchUserProfile}}}
      >
        <Probe />
      </ThunderIDProvider>,
    );
  };

  afterEach(() => {
    user = null;
  });

  it('re-reads /users/me into the profile', async () => {
    mocks.client.signedIn = true;
    renderWithProbe();
    await waitFor(() => expect(user?.profile?.['userName']).toBe('alice'));

    mocks.getUsersMe = vi.fn(() => Promise.resolve({sub: 'user-1', userName: 'alice', verified: 'yes'}));
    await user!.revalidateProfile();

    await waitFor(() => expect(user?.profile?.['verified']).toBe('yes'));
    expect(user?.flattenedProfile?.['verified']).toBe('yes');
    expect(mocks.getUsersMe).toHaveBeenCalledTimes(1);
  });

  it('does not fetch the profile when the app turned profile fetching off', async () => {
    renderWithProbe(false);
    await waitFor(() => expect(user).not.toBeNull());

    await user!.revalidateProfile();

    expect(mocks.getUsersMe).not.toHaveBeenCalled();
  });

  it('reads the self-service flow handles from the same /users/me/meta response as the schema', async () => {
    mocks.client.signedIn = true;
    mocks.getUsersMeMeta = vi.fn(() =>
      Promise.resolve({
        flows: {attributeVerification: {handle: 'email-link-self-verification'}},
        schema: {email: {type: 'email'}},
      }),
    );
    renderWithProbe();

    await waitFor(() => expect(user?.userSchema).toEqual({email: {type: 'email'}}));
    expect(user?.selfFlows).toEqual({attributeVerification: {handle: 'email-link-self-verification'}});
    expect(mocks.getUsersMeMeta).toHaveBeenCalledTimes(1);
  });

  it('leaves the self-service flow handles unset when /users/me/meta names none', async () => {
    mocks.client.signedIn = true;
    mocks.getUsersMeMeta = vi.fn(() => Promise.resolve({schema: {email: {type: 'email'}}}));
    renderWithProbe();

    await waitFor(() => expect(user?.userSchema).toEqual({email: {type: 'email'}}));
    expect(user?.selfFlows).toBeNull();
  });

  it('leaves the self-service flow handles unset when /users/me/meta fails', async () => {
    mocks.client.signedIn = true;
    mocks.getUsersMeMeta = vi.fn(() => Promise.reject(new Error('offline')));
    renderWithProbe();

    await waitFor(() => expect(user?.profile?.['userName']).toBe('alice'));
    expect(mocks.getUsersMeMeta).toHaveBeenCalledTimes(1);
    expect(user?.selfFlows).toBeNull();
  });
});

describe('ThunderIDProvider signIn errors', () => {
  let signIn: ((...args: unknown[]) => Promise<unknown>) | null = null;

  const Probe = (): ReactElement => {
    const context: {signIn: (...args: unknown[]) => Promise<unknown>} = useThunderID() as never;

    useEffect(() => {
      signIn = context.signIn;
    });

    return <div data-testid="probe" />;
  };

  const renderWithProbe = (): void => {
    render(
      <ThunderIDProvider baseUrl="https://localhost:8090" clientId="test-client" preferences={{resolveFromMeta: false}}>
        <Probe />
      </ThunderIDProvider>,
    );
  };

  afterEach(() => {
    signIn = null;
  });

  it('rethrows an API error unchanged, keeping its status and server code', async () => {
    renderWithProbe();
    await waitFor(() => expect(signIn).not.toBeNull());

    const apiError: ThunderIDAPIError = new ThunderIDAPIError(
      JSON.stringify({code: 'FES-1004', message: {defaultValue: 'Invalid request', key: 'error.invalid_request'}}),
      'executeEmbeddedSignInFlow-ResponseError-100',
      'javascript',
      400,
      'Bad Request',
    );
    mocks.client.signIn.mockRejectedValueOnce(apiError);

    await expect(signIn!({executionId: 'exec-1'})).rejects.toBe(apiError);
  });

  it('wraps any other failure as a runtime error', async () => {
    renderWithProbe();
    await waitFor(() => expect(signIn).not.toBeNull());

    mocks.client.signIn.mockRejectedValueOnce(new Error('boom'));

    await expect(signIn!({executionId: 'exec-1'})).rejects.toBeInstanceOf(ThunderIDRuntimeError);
  });
});

describe('ThunderIDProvider callback while signed in', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('completes a switch that returns with a code while the previous session is signed in', async () => {
    mocks.client.signedIn = true;
    window.history.replaceState(null, '', '/?code=code-1&state=instance_0_request-1');

    renderProvider();

    await waitFor(() => expect(mocks.client.signIn).toHaveBeenCalledOnce());
    await waitFor(() => expect(mocks.getUsersMe).toHaveBeenCalled());
  });

  it('does not sign in again when the URL carries no callback', async () => {
    mocks.client.signedIn = true;

    renderProvider();

    await waitFor(() => expect(mocks.getUsersMe).toHaveBeenCalled());
    await settle();

    expect(mocks.client.signIn).not.toHaveBeenCalled();
  });

  it('ignores a callback meant for another instance', async () => {
    mocks.client.signedIn = true;
    window.history.replaceState(null, '', '/?code=code-1&state=instance_9_request-1');

    renderProvider();

    await waitFor(() => expect(mocks.getUsersMe).toHaveBeenCalled());
    await settle();

    expect(mocks.client.signIn).not.toHaveBeenCalled();
  });

  it('keeps the current session when the switch cannot be completed', async () => {
    mocks.client.signedIn = true;
    mocks.client.signIn.mockRejectedValueOnce(new Error('state mismatch'));
    window.history.replaceState(null, '', '/?code=code-1&state=instance_0_request-1');

    renderProvider();

    await waitFor(() => expect(mocks.client.signIn).toHaveBeenCalledOnce());
    await waitFor(() => expect(mocks.getUsersMe).toHaveBeenCalled());

    expect(mocks.client.clearSession).not.toHaveBeenCalled();
  });
});

describe('ThunderIDProvider reInitialize', () => {
  type Context = ReturnType<typeof useThunderID>;

  function Probe({onContext}: {onContext: (context: Context) => void}): ReactElement {
    const context: Context = useThunderID();

    useEffect(() => {
      onContext(context);
    });

    return <div data-testid="mode">{context.preferences?.theme?.mode ?? 'unset'}</div>;
  }

  const renderWithProbe = async (): Promise<{context: () => Context}> => {
    const captured: {current?: Context} = {};

    render(
      <ThunderIDProvider
        baseUrl="https://localhost:8090"
        clientId="test-client"
        preferences={{resolveFromMeta: false, theme: {direction: 'rtl'}}}
      >
        <Probe
          onContext={(context: Context): void => {
            captured.current = context;
          }}
        />
      </ThunderIDProvider>,
    );
    await waitFor(() => expect(captured.current).toBeDefined());

    return {context: (): Context => captured.current!};
  };

  it('applies preferences on top of the provider’s own, without re-initializing the client', async () => {
    const {context} = await renderWithProbe();

    await context().reInitialize({preferences: {theme: {mode: 'dark'}}});

    await waitFor(() => expect(screen.getByTestId('mode').textContent).toBe('dark'));
    await waitFor(() =>
      expect(context().preferences).toEqual({resolveFromMeta: false, theme: {direction: 'rtl', mode: 'dark'}}),
    );
    expect(mocks.client.reInitialize).not.toHaveBeenCalled();
  });

  it('replaces the preferences of an earlier call, so an empty object removes them', async () => {
    const {context} = await renderWithProbe();

    await context().reInitialize({preferences: {theme: {mode: 'dark'}}});
    await waitFor(() => expect(screen.getByTestId('mode').textContent).toBe('dark'));

    await context().reInitialize({preferences: {}});

    await waitFor(() => expect(screen.getByTestId('mode').textContent).toBe('unset'));
    await waitFor(() => expect(context().preferences).toEqual({resolveFromMeta: false, theme: {direction: 'rtl'}}));
  });

  it('re-initializes the client with the rest of the configuration, and not the preferences', async () => {
    const {context} = await renderWithProbe();

    await context().reInitialize({preferences: {theme: {mode: 'dark'}}, scopes: 'openid email'});

    expect(mocks.client.reInitialize).toHaveBeenCalledWith({scopes: 'openid email'});
    await waitFor(() => expect(screen.getByTestId('mode').textContent).toBe('dark'));
  });
});
