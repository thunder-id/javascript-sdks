// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {useI18n, useThunderID} from '@thunderid/vue';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Mock} from 'vitest';
import {type App, createApp, h, nextTick, type Ref, ref} from 'vue';
import NuxtThunderIDDevtools from '../../nuxt/ThunderIDDevtools';
import isDevtoolsEnabled from '../../utils/isDevtoolsEnabled';
import {saveOverrides} from '../../utils/overridesStore';
import ThunderIDDevtools from '../ThunderIDDevtools';

vi.mock('@thunderid/vue', () => ({useI18n: vi.fn(), useThunderID: vi.fn()}));
vi.mock('../../utils/isDevtoolsEnabled', () => ({default: vi.fn()}));

const reInitialize: Mock<(config: Record<string, unknown>) => Promise<boolean>> = vi.fn();
const isInitialized: Ref<boolean> = ref(false);
let app: App | undefined;
let container: HTMLElement;

const settle = async (): Promise<void> => {
  await nextTick();
  await new Promise<void>((resolve: () => void) => {
    setTimeout(resolve, 0);
  });
};

const shadow = (): ShadowRoot | null => document.querySelector('[data-devtools-root]')?.shadowRoot ?? null;

beforeEach(() => {
  reInitialize.mockReset().mockResolvedValue(true);
  isInitialized.value = false;
  vi.mocked(isDevtoolsEnabled).mockReturnValue(true);
  vi.mocked(useI18n).mockReturnValue({currentLanguage: ref('en-US')} as unknown as ReturnType<typeof useI18n>);
  vi.mocked(useThunderID).mockReturnValue({
    baseUrl: 'https://localhost:8090',
    clearSession: vi.fn(),
    getStorageManager: () => ({getConfigData: () => Promise.resolve({clientId: 'app'})}),
    isInitialized,
    preferences: undefined,
    reInitialize,
    vendor: 'thunderid',
  } as unknown as ReturnType<typeof useThunderID>);
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  container.remove();
  window.sessionStorage.clear();
});

describe('ThunderIDDevtools for Vue', () => {
  it('mounts the panel once the SDK is initialized, and removes it on unmount', async () => {
    app = createApp({render: () => h(ThunderIDDevtools, {initialOpen: true})});
    app.mount(container);
    await settle();

    expect(shadow()).toBeNull();

    isInitialized.value = true;
    await settle();

    expect(shadow()!.querySelector('.head .mono')!.textContent).toBe('https://localhost:8090');
    expect(shadow()!.querySelector<HTMLInputElement>('#field-1')!.value).toBe('app');
    expect(shadow()!.querySelector<HTMLInputElement>('#field-1')!.disabled).toBe(false);

    app.unmount();
    app = undefined;

    expect(shadow()).toBeNull();
  });

  it('applies stored changes through reInitialize', async () => {
    saveOverrides({scopes: 'openid email'});
    isInitialized.value = true;
    app = createApp({render: () => h(ThunderIDDevtools)});
    app.mount(container);
    await settle();

    expect(reInitialize).toHaveBeenCalledWith({scopes: 'openid email'});
  });

  it('renders nothing in a production build', async () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(false);
    isInitialized.value = true;
    app = createApp({render: () => h(ThunderIDDevtools)});
    app.mount(container);
    await settle();

    expect(shadow()).toBeNull();
  });
});

describe('ThunderIDDevtools for Nuxt', () => {
  it('leaves only preferences changeable, and applies only those', async () => {
    saveOverrides({preferences: {theme: {mode: 'dark'}}, scopes: 'openid email'});
    isInitialized.value = true;
    app = createApp({render: () => h(NuxtThunderIDDevtools, {initialOpen: true})});
    app.mount(container);
    await settle();

    expect(reInitialize).toHaveBeenCalledTimes(1);
    expect(reInitialize).toHaveBeenCalledWith({preferences: {theme: {mode: 'dark'}}});
    expect(shadow()!.querySelector<HTMLInputElement>('#field-1')!.disabled).toBe(true);
  });

  it('offers the languages configured on the server', async () => {
    vi.mocked(useThunderID).mockReturnValue({
      clearSession: vi.fn(),
      getStorageManager: () => ({getConfigData: () => Promise.resolve({})}),
      isInitialized,
      meta: ref({i18n: {language: 'en-US', languages: ['en-US', 'ta-IN']}}),
      preferences: undefined,
      reInitialize,
      vendor: 'thunderid',
    } as unknown as ReturnType<typeof useThunderID>);
    isInitialized.value = true;

    app = createApp({render: () => h(ThunderIDDevtools, {initialOpen: true})});
    app.mount(container);
    await settle();

    Array.from(shadow()!.querySelectorAll('button'))
      .find((item: HTMLButtonElement) => item.textContent === 'Language')!
      .click();

    const select: HTMLSelectElement = shadow()!.querySelector('.grid select')!;

    expect(Array.from(select.options).map((option: HTMLOptionElement) => option.value)).toEqual(['', 'en-US', 'ta-IN']);
  });
});
