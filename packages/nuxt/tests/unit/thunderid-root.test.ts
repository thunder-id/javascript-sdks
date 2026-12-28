// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/* eslint-disable @typescript-eslint/typedef, sort-keys, @typescript-eslint/no-unused-vars, no-restricted-syntax */

import {generateFlattenedUserProfile} from '@thunderid/browser';
import {FlowMetaProvider, FlowProvider, I18nProvider, ThemeProvider, UserProvider} from '@thunderid/vue';
import {describe, it, expect, vi, beforeEach} from 'vitest';

// ── Imports (after mocks) ─────────────────────────────────────────────────────

import ThunderIDRoot from '../../src/runtime/components/ThunderIDRoot';
import {
  getPreferencesOverrideStateKey,
  getSelfFlowsStateKey,
  getUserProfileStateKey,
} from '../../src/runtime/utils/stateKeys';
import {useRuntimeConfig} from '#imports';

// ── Module mocks ──────────────────────────────────────────────────────────────

// Provide minimal stubs for @thunderid/vue providers. They are used purely as
// VNode type markers so we can locate them in the rendered VNode tree.
vi.mock('@thunderid/vue', () => ({
  ThemeProvider: {name: 'ThemeProvider'},
  UserProvider: {name: 'UserProvider'},
  FlowProvider: {name: 'FlowProvider'},
  FlowMetaProvider: {name: 'FlowMetaProvider'},
  I18nProvider: {name: 'I18nProvider'},
}));

vi.mock('@thunderid/browser', async (importOriginal) => ({
  deepMerge: (await importOriginal<typeof import('@thunderid/browser')>()).deepMerge,
  generateFlattenedUserProfile: vi.fn((_user: any, _schemas: any) => ({email: 'updated@example.com'})),
}));

// Stub Nuxt composables so the component's setup() can run in pure Node.
const mockStateStore: Map<string, {value: any}> = new Map();

vi.mock('#imports', () => ({
  useState: vi.fn((key: string, init?: () => any) => {
    if (!mockStateStore.has(key)) {
      mockStateStore.set(key, {value: init ? init() : null});
    }
    return mockStateStore.get(key)!;
  }),
  useRuntimeConfig: vi.fn(() => ({
    public: {thunderid: {preferences: undefined}},
  })),
}));

// ── Test fixtures ─────────────────────────────────────────────────────────────

const MOCK_USER_PROFILE = {
  profile: {sub: 'user-123', email: 'test@example.com'},
  flattenedProfile: {email: 'test@example.com'},
};

const MOCK_AUTH_STATE = {isSignedIn: true, user: {sub: 'user-123'}, isLoading: false};

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Seed the five useState stores and call ThunderIDRoot.setup(). */
function buildRenderFn(
  preferences?: Record<string, any>,
  stateOverrides?: {
    auth?: any;
    currentOrg?: any;
    myOrgs?: any;
    userProfile?: any;
  },
): () => any {
  // Use explicit `in` checks so that passing `null` is honoured as the desired
  // value rather than being coerced to the default by the `??` operator.
  const hasOverrides = stateOverrides !== undefined;
  mockStateStore.set('thunderid:user-profile', {
    value: hasOverrides && 'userProfile' in stateOverrides ? stateOverrides.userProfile : MOCK_USER_PROFILE,
  });
  mockStateStore.set('thunderid:auth', {
    value: hasOverrides && 'auth' in stateOverrides ? stateOverrides.auth : MOCK_AUTH_STATE,
  });

  // Provide preferences via runtime config
  vi.mocked(useRuntimeConfig).mockReturnValue({
    public: {thunderid: {preferences}},
  } as any);

  const setupFn = (ThunderIDRoot as any).setup;
  return setupFn(
    {},
    {
      slots: {default: () => null},
      emit: () => {},
      attrs: {},
      expose: () => {},
    },
  );
}

/** Traverse a VNode tree to find the VNode whose `type` matches the target. */
function findByType(vnode: any, target: any): any | null {
  if (!vnode || typeof vnode !== 'object') return null;
  if (vnode.type === target) return vnode;
  if (vnode.children && typeof vnode.children === 'object') {
    if (typeof vnode.children.default === 'function') {
      const child = vnode.children.default();
      const nodes = Array.isArray(child) ? child : [child];
      for (const node of nodes) {
        const found = findByType(node, target);
        if (found) return found;
      }
    }
  }
  return null;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ThunderIDRoot component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStateStore.clear();
    // Re-apply the $fetch global that Nuxt provides at runtime
    (global as any).$fetch = vi.fn().mockResolvedValue({});
  });

  // ── Provider tree structure ─────────────────────────────────────────────

  it('renders all six providers in the correct nesting order', () => {
    const renderFn = buildRenderFn();
    const root = renderFn();

    expect(root.type).toBe(I18nProvider);
    const flowMeta = findByType(root, FlowMetaProvider);
    expect(flowMeta).not.toBeNull();
    // FlowMetaProvider is always enabled — it fetches v2 flow metadata
    // (theme/branding, server-side i18n translations) for `useFlowMeta()`.
    expect(flowMeta!.props.enabled).toBe(true);
    const theme = findByType(root, ThemeProvider);
    expect(theme).not.toBeNull();
    const flow = findByType(root, FlowProvider);
    expect(flow).not.toBeNull();
    const user = findByType(root, UserProvider);
    expect(user).not.toBeNull();
  });

  // ── Default preferences (all features enabled) ──────────────────────────

  it('passes full profile data to UserProvider when fetchUserProfile is enabled (default)', () => {
    const renderFn = buildRenderFn();
    const root = renderFn();

    const vnode = findByType(root, UserProvider);
    expect(vnode!.props.profile).toEqual(MOCK_USER_PROFILE);
    expect(vnode!.props.flattenedProfile).toEqual(MOCK_USER_PROFILE.flattenedProfile);
  });

  it('passes user callbacks to UserProvider when fetchUserProfile is enabled (default)', () => {
    const renderFn = buildRenderFn();
    const root = renderFn();

    const vnode = findByType(root, UserProvider);
    expect(vnode!.props.onUpdateProfile).toBeTypeOf('function');
    expect(vnode!.props.updateProfile).toBeTypeOf('function');
    expect(vnode!.props.revalidateProfile).toBeTypeOf('function');
  });

  // ── Self-service flow handles from /users/me/meta ─────────────────────────

  it('passes the SSR-seeded self-service flow handles to UserProvider', () => {
    mockStateStore.set(getSelfFlowsStateKey(), {
      value: {attributeVerification: {handle: 'email-link-self-verification'}},
    });
    const root = buildRenderFn()();

    const vnode = findByType(root, UserProvider);
    expect(vnode!.props.selfFlows).toEqual({attributeVerification: {handle: 'email-link-self-verification'}});
  });

  it('re-reads the self-service flow handles with the profile', async () => {
    (global as any).$fetch = vi.fn().mockResolvedValue({
      ...MOCK_USER_PROFILE,
      selfFlows: {attributeVerification: {handle: 'email-link-self-verification'}},
      userSchema: {email: {type: 'email'}},
    });
    const root = buildRenderFn()();

    await findByType(root, UserProvider)!.props.revalidateProfile();

    expect(mockStateStore.get(getSelfFlowsStateKey())!.value).toEqual({
      attributeVerification: {handle: 'email-link-self-verification'},
    });
    expect(mockStateStore.get(getUserProfileStateKey())!.value).toEqual(MOCK_USER_PROFILE);
  });

  it('passes no self-service flow handles when fetchUserProfile is false', () => {
    mockStateStore.set(getSelfFlowsStateKey(), {
      value: {attributeVerification: {handle: 'email-link-self-verification'}},
    });
    const root = buildRenderFn({user: {fetchUserProfile: false}})();

    expect(findByType(root, UserProvider)!.props.selfFlows).toBeNull();
  });

  // ── preferences.user.fetchUserProfile: false ─────────────────────────────

  it('passes profile:null to UserProvider when fetchUserProfile is false', () => {
    const renderFn = buildRenderFn({user: {fetchUserProfile: false}});
    const root = renderFn();

    const vnode = findByType(root, UserProvider);
    expect(vnode!.props.profile).toBeNull();
    expect(vnode!.props.flattenedProfile).toBeNull();
  });

  it('omits user callbacks from UserProvider when fetchUserProfile is false', () => {
    const renderFn = buildRenderFn({user: {fetchUserProfile: false}});
    const root = renderFn();

    const vnode = findByType(root, UserProvider);
    expect(vnode!.props.onUpdateProfile).toBeUndefined();
    expect(vnode!.props.updateProfile).toBeUndefined();
    expect(vnode!.props.revalidateProfile).toBeUndefined();
  });

  // ── onUpdateProfile callback logic ────────────────────────────────────────

  it('onUpdateProfile updates userProfileState optimistically', () => {
    const renderFn = buildRenderFn();
    const root = renderFn();

    const userProviderVNode = findByType(root, UserProvider);
    const {onUpdateProfile} = userProviderVNode!.props;

    const updatedUser = {sub: 'user-123', email: 'new@example.com'};
    onUpdateProfile(updatedUser);

    const userProfileState = mockStateStore.get('thunderid:user-profile')!;
    expect(userProfileState.value.profile).toEqual(updatedUser);
    expect(userProfileState.value.flattenedProfile).toBeDefined();
    expect(generateFlattenedUserProfile).toHaveBeenCalledWith(updatedUser);
  });

  it('onUpdateProfile keeps thunderid:auth user in sync', () => {
    const renderFn = buildRenderFn();
    const root = renderFn();

    const userProviderVNode = findByType(root, UserProvider);
    const {onUpdateProfile} = userProviderVNode!.props;

    const updatedUser = {sub: 'user-123', email: 'synced@example.com'};
    onUpdateProfile(updatedUser);

    const authState = mockStateStore.get('thunderid:auth')!;
    expect(authState.value.user).toEqual(updatedUser);
  });

  it('onUpdateProfile with no prior profile creates new profile state', () => {
    const renderFn = buildRenderFn(undefined, {userProfile: null});
    const root = renderFn();

    const userProviderVNode = findByType(root, UserProvider);
    // profile prop is null but callbacks are still provided (profile gating
    // checks the preference flag, not the actual state value)
    const {onUpdateProfile} = userProviderVNode!.props;
    expect(onUpdateProfile).toBeTypeOf('function');

    const freshUser = {sub: 'user-456', email: 'fresh@example.com'};
    onUpdateProfile(freshUser);

    const userProfileState = mockStateStore.get('thunderid:user-profile')!;
    expect(userProfileState.value.profile).toEqual(freshUser);
  });

  // ── i18n preference passthrough ───────────────────────────────────────────

  it('forwards i18n preferences to I18nProvider', () => {
    const i18nPrefs = {defaultLocale: 'en', fallbackLocale: 'en'};
    const renderFn = buildRenderFn({i18n: i18nPrefs});
    const root = renderFn();

    expect(root.type).toBe(I18nProvider);
    expect(root.props.preferences).toEqual(i18nPrefs);
  });

  // ── Preferences given to reInitialize at runtime ──────────────────────────

  it('applies runtime preferences on top of the configured ones', () => {
    mockStateStore.set(getPreferencesOverrideStateKey(), {
      value: {i18n: {language: 'fr-FR'}, theme: {mode: 'dark', overrides: {colors: {primary: {main: '#e5484d'}}}}},
    });

    const renderFn = buildRenderFn({i18n: {fallbackLanguage: 'en-US'}, theme: {mode: 'light'}});
    const root = renderFn();

    expect(root.props.preferences).toEqual({fallbackLanguage: 'en-US', language: 'fr-FR'});
    const theme = findByType(root, ThemeProvider);
    expect(theme!.props.mode).toBe('dark');
    expect(theme!.props.theme).toEqual({colors: {primary: {main: '#e5484d'}}});
  });

  it('follows a runtime change, and goes back to the configured preferences when it is removed', () => {
    const renderFn = buildRenderFn({theme: {mode: 'light'}});

    expect(findByType(renderFn(), ThemeProvider)!.props.mode).toBe('light');
    expect(findByType(renderFn(), ThemeProvider)!.props.theme).toBeUndefined();

    mockStateStore.get(getPreferencesOverrideStateKey())!.value = {theme: {mode: 'dark'}};
    // The mocked state is not reactive, so a fresh setup stands in for the re-render.
    expect(findByType(buildRenderFn({theme: {mode: 'light'}})(), ThemeProvider)!.props.mode).toBe('dark');

    mockStateStore.get(getPreferencesOverrideStateKey())!.value = undefined;
    expect(findByType(buildRenderFn({theme: {mode: 'light'}})(), ThemeProvider)!.props.mode).toBe('light');
  });

  it('passes a runtime text direction to the theme', () => {
    mockStateStore.set(getPreferencesOverrideStateKey(), {value: {theme: {direction: 'rtl'}}});

    expect(findByType(buildRenderFn(undefined)(), ThemeProvider)!.props.theme).toEqual({direction: 'rtl'});
  });

  it('applies runtime preferences when none are configured, whatever the runtime config holds there', () => {
    mockStateStore.set(getPreferencesOverrideStateKey(), {value: {theme: {mode: 'dark'}}});

    expect(findByType(buildRenderFn('' as any)(), ThemeProvider)!.props.mode).toBe('dark');
    expect(findByType(buildRenderFn(undefined)(), ThemeProvider)!.props.mode).toBe('dark');
  });
});
