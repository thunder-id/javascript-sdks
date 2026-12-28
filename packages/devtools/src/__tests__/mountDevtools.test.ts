// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {afterEach, describe, expect, it, vi} from 'vitest';
import applyDevtoolsOverrides from '../applyDevtoolsOverrides';
import {DevtoolsAdapter, DevtoolsConfig, DevtoolsUnmount} from '../models/devtools';
import mountDevtools from '../mountDevtools';
import isDevtoolsEnabled from '../utils/isDevtoolsEnabled';
import {saveOverrides} from '../utils/overridesStore';

vi.mock('../utils/isDevtoolsEnabled', () => ({default: vi.fn()}));

const adapter: DevtoolsAdapter = {
  apply: vi.fn<DevtoolsAdapter['apply']>().mockResolvedValue(undefined),
  getConfig: (): DevtoolsConfig => ({}),
};

let unmount: DevtoolsUnmount | undefined;

afterEach(() => {
  unmount?.();
  unmount = undefined;
  window.sessionStorage.clear();
});

describe('mountDevtools', () => {
  it('adds one panel to the page, and removes it', () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(true);
    unmount = mountDevtools({adapter});

    const second: DevtoolsUnmount = mountDevtools({adapter});

    expect(document.querySelectorAll('[data-devtools-root]')).toHaveLength(1);

    second();

    expect(document.querySelectorAll('[data-devtools-root]')).toHaveLength(1);

    unmount();

    expect(document.querySelector('[data-devtools-root]')).toBeNull();
  });

  it('adds nothing in a production build', () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(false);
    unmount = mountDevtools({adapter});

    expect(document.querySelector('[data-devtools-root]')).toBeNull();
  });
});

describe('applyDevtoolsOverrides', () => {
  it('puts the stored changes on top of the configuration in a development build', () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(true);
    saveOverrides({baseUrl: 'https://localhost:9443', preferences: {theme: {mode: 'dark'}}});

    expect(applyDevtoolsOverrides({baseUrl: 'https://localhost:8090', clientId: 'app'})).toEqual({
      baseUrl: 'https://localhost:9443',
      clientId: 'app',
      preferences: {theme: {mode: 'dark'}},
    });
  });

  it('reads the changes stored under the configuration’s vendor', () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(true);
    saveOverrides({clientId: 'other-app'}, 'acme');

    expect(applyDevtoolsOverrides({clientId: 'app'})).toEqual({clientId: 'app'});
    expect(applyDevtoolsOverrides({clientId: 'app', vendor: 'acme'})).toEqual({clientId: 'other-app', vendor: 'acme'});
  });

  it('returns the configuration untouched in a production build, whatever is stored', () => {
    vi.mocked(isDevtoolsEnabled).mockReturnValue(false);
    saveOverrides({baseUrl: 'https://attacker.example'});

    const config: {baseUrl: string} = {baseUrl: 'https://localhost:8090'};

    expect(applyDevtoolsOverrides(config)).toBe(config);
  });
});
