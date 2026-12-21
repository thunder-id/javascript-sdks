// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {cleanup, render} from '@testing-library/react';
import {useThunderID} from '@thunderid/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import type {Mock} from 'vitest';
import isDevtoolsEnabled from '../../utils/isDevtoolsEnabled';
import {saveOverrides} from '../../utils/overridesStore';
import ThunderIDDevtools from '../ThunderIDDevtools';

vi.mock('@thunderid/react', () => ({
  useThunderID: vi.fn(),
  useTranslation: vi.fn(() => ({currentLanguage: 'en-US'})),
}));
vi.mock('../../utils/isDevtoolsEnabled', () => ({default: vi.fn()}));

const reInitialize: Mock<(config: Record<string, unknown>) => Promise<boolean>> = vi.fn();

const settle = async (): Promise<void> => {
  await new Promise<void>((resolve: () => void) => {
    setTimeout(resolve, 0);
  });
};

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe('ThunderIDDevtools for Next.js', () => {
  it('shows what the context carries, and leaves only preferences changeable', async () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(true);
    reInitialize.mockReset().mockResolvedValue(true);
    saveOverrides({preferences: {theme: {mode: 'dark'}}, scopes: 'openid email'});
    vi.mocked(useThunderID).mockReturnValue({
      baseUrl: 'https://localhost:8090',
      clearSession: vi.fn(),
      // The Next.js SDK has no client-side record of its configuration.
      getStorageManager: () => Promise.resolve(null),
      isInitialized: true,
      preferences: undefined,
      reInitialize,
      scopes: ['openid', 'profile'],
      vendor: 'thunderid',
    } as unknown as ReturnType<typeof useThunderID>);

    render(<ThunderIDDevtools initialOpen />);
    await settle();

    const shadow: ShadowRoot = document.querySelector('[data-devtools-root]')!.shadowRoot!;

    expect(reInitialize).toHaveBeenCalledTimes(1);
    expect(reInitialize).toHaveBeenCalledWith({preferences: {theme: {mode: 'dark'}}});
    expect(shadow.querySelector<HTMLInputElement>('#field-0')!.value).toBe('https://localhost:8090');
    expect(shadow.querySelector<HTMLInputElement>('#field-0')!.disabled).toBe(true);
    expect(shadow.querySelector<HTMLInputElement>('#field-2')!.value).toBe('openid profile');
  });
});
