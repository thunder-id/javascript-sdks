// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {cleanup, render} from '@testing-library/react';
import {useThunderID} from '@thunderid/react';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Mock} from 'vitest';
import isDevtoolsEnabled from '../../utils/isDevtoolsEnabled';
import {saveOverrides} from '../../utils/overridesStore';
import ThunderIDDevtools from '../ThunderIDDevtools';

vi.mock('../../utils/isDevtoolsEnabled', () => ({default: vi.fn()}));

vi.mock('@thunderid/react', () => ({
  useThunderID: vi.fn(),
  useTranslation: vi.fn(() => ({currentLanguage: 'en-US'})),
}));

const reInitialize: Mock<(config: Record<string, unknown>) => Promise<boolean>> = vi.fn();

const settle = async (): Promise<void> => {
  await new Promise<void>((resolve: () => void) => {
    setTimeout(resolve, 0);
  });
};

const useContext = (isInitialized: boolean): void => {
  vi.mocked(useThunderID).mockReturnValue({
    clearSession: vi.fn(),
    getStorageManager: () =>
      Promise.resolve({getConfigData: () => Promise.resolve({baseUrl: 'https://localhost:8090'})}),
    isInitialized,
    preferences: {theme: {mode: 'light'}},
    reInitialize,
    vendor: 'thunderid',
  } as unknown as ReturnType<typeof useThunderID>);
};

beforeEach(() => {
  reInitialize.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe('ThunderIDDevtools', () => {
  it('mounts the panel once the SDK is initialized, and removes it on unmount', async () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(true);
    useContext(false);

    const {rerender, unmount} = render(<ThunderIDDevtools initialOpen />);

    expect(document.querySelector('[data-devtools-root]')).toBeNull();

    useContext(true);
    rerender(<ThunderIDDevtools initialOpen />);
    await settle();

    const shadow: ShadowRoot = document.querySelector('[data-devtools-root]')!.shadowRoot!;

    expect(shadow.querySelector('section')).not.toBeNull();
    expect(shadow.querySelector('.head .mono')!.textContent).toBe('https://localhost:8090');

    unmount();

    expect(document.querySelector('[data-devtools-root]')).toBeNull();
  });

  it('applies stored changes through reInitialize', async () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(true);
    saveOverrides({scopes: 'openid email'});
    useContext(true);

    render(<ThunderIDDevtools />);
    await settle();

    expect(reInitialize).toHaveBeenCalledWith({scopes: 'openid email'});
  });

  it('renders nothing and applies nothing in a production build', async () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(false);
    saveOverrides({scopes: 'openid email'});
    useContext(true);

    render(<ThunderIDDevtools />);
    await settle();

    expect(document.querySelector('[data-devtools-root]')).toBeNull();
    expect(reInitialize).not.toHaveBeenCalled();
  });

  it('offers the languages configured on the server', async () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(true);
    vi.mocked(useThunderID).mockReturnValue({
      clearSession: vi.fn(),
      getStorageManager: () => Promise.resolve({getConfigData: () => Promise.resolve({})}),
      isInitialized: true,
      meta: {i18n: {language: 'en-US', languages: ['en-US', 'si-LK']}},
      preferences: undefined,
      reInitialize,
      vendor: 'thunderid',
    } as unknown as ReturnType<typeof useThunderID>);

    render(<ThunderIDDevtools initialOpen />);
    await settle();

    const shadow: ShadowRoot = document.querySelector('[data-devtools-root]')!.shadowRoot!;

    Array.from(shadow.querySelectorAll('button'))
      .find((item: HTMLButtonElement) => item.textContent === 'Language')!
      .click();

    const select: HTMLSelectElement = shadow.querySelector('.grid select')!;

    expect(Array.from(select.options).map((option: HTMLOptionElement) => option.value)).toEqual(['', 'en-US', 'si-LK']);
  });
});
