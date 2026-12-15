// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Mock} from 'vitest';
import {DevtoolsAdapter, DevtoolsConfig, DevtoolsUnmount} from '../../models/devtools';
import {loadOverrides, saveOverrides} from '../../utils/overridesStore';
import createPanel from '../createPanel';

const BASE: DevtoolsConfig = {baseUrl: 'https://localhost:8090', clientId: 'app', scopes: ['openid', 'profile']};

let unmount: DevtoolsUnmount | undefined;
let apply: Mock<DevtoolsAdapter['apply']>;
let clearSession: Mock<() => Promise<void>>;
let reload: Mock<() => void>;

const shadow = (): ShadowRoot => document.querySelector('[data-devtools-root]')!.shadowRoot!;

const settle = async (): Promise<void> => {
  await new Promise<void>((resolve: () => void) => {
    setTimeout(resolve, 0);
  });
};

const mount = async (initialOpen = true): Promise<void> => {
  unmount = createPanel({adapter: {apply, clearSession, getConfig: (): DevtoolsConfig => BASE}, initialOpen}, reload);
  await settle();
};

const button = (name: string): HTMLButtonElement =>
  Array.from(shadow().querySelectorAll('button')).find(
    (item: HTMLButtonElement) => item.textContent === name || item.getAttribute('aria-label') === name,
  )!;

const field = <T extends HTMLElement = HTMLInputElement>(label: string): T => {
  const match: HTMLLabelElement = Array.from(shadow().querySelectorAll('label')).find((item: HTMLLabelElement) =>
    item.textContent.startsWith(label),
  )!;

  return shadow().getElementById(match.getAttribute('for')!) as T;
};

const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  input.value = value;
  input.dispatchEvent(new Event('input', {bubbles: true}));
};

const choose = (select: HTMLSelectElement, value: string): void => {
  select.value = value;
  select.dispatchEvent(new Event('change', {bubbles: true}));
};

beforeEach(() => {
  apply = vi.fn<DevtoolsAdapter['apply']>().mockResolvedValue(undefined);
  clearSession = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  reload = vi.fn<() => void>();
});

afterEach(() => {
  unmount?.();
  unmount = undefined;
  window.sessionStorage.clear();
});

describe('createPanel', () => {
  it('starts as a labelled button and opens into a labelled panel showing the app’s configuration', async () => {
    await mount(false);

    expect(shadow().querySelector('section')).toBeNull();
    expect(button('Open ThunderID devtools').getAttribute('aria-expanded')).toBe('false');

    button('Open ThunderID devtools').click();

    expect(shadow().querySelector('section')!.getAttribute('aria-label')).toBe('ThunderID devtools');
    expect(field('Base URL').value).toBe('https://localhost:8090');
    expect(field('Scopes').value).toBe('openid profile');
    expect(button('Apply').disabled).toBe(true);
    expect(apply).not.toHaveBeenCalled();
  });

  it('closes with Escape and remembers that it was closed', async () => {
    await mount();

    shadow()
      .querySelector('section')!
      .dispatchEvent(new KeyboardEvent('keydown', {bubbles: true, key: 'Escape'}));

    expect(shadow().querySelector('section')).toBeNull();

    unmount!();
    await mount(true);

    expect(shadow().querySelector('section')).toBeNull();
  });

  it('applies a changed setting by re-initializing, only when Apply is pressed', async () => {
    await mount();

    type(field('Scopes'), 'openid email');

    expect(apply).not.toHaveBeenCalled();
    expect(shadow().querySelector('pre')!.textContent).toContain("scopes: 'openid email'");

    button('Apply').click();
    await settle();

    expect(apply).toHaveBeenCalledWith({scopes: 'openid email'});
    expect(reload).not.toHaveBeenCalled();
    expect(loadOverrides()).toEqual({scopes: 'openid email'});
    expect(button('Apply').disabled).toBe(true);
  });

  it('clears the session and reloads for a setting the session belongs to', async () => {
    await mount();

    type(field('Client ID'), 'other-app');

    expect(button('Apply and reload')).toBeDefined();

    button('Apply and reload').click();
    await settle();

    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(apply).not.toHaveBeenCalled();
    expect(loadOverrides()).toEqual({clientId: 'other-app'});
  });

  it('never stores or applies an address that is not http or https', async () => {
    await mount();

    type(field('Base URL'), 'javascript:alert(1)');

    expect(field('Base URL').getAttribute('aria-invalid')).toBe('true');
    expect(button('Apply').disabled).toBe(true);
    expect(loadOverrides()).toEqual({});
  });

  it('applies a theme change straight away, leaving other changes for Apply', async () => {
    await mount();

    type(field('Scopes'), 'openid email');
    button('Theme').click();
    choose(field<HTMLSelectElement>('Mode'), 'dark');
    await settle();

    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({preferences: {theme: {mode: 'dark'}}});
    expect(loadOverrides()).toEqual({preferences: {theme: {mode: 'dark'}}});
    expect(button('Apply').disabled).toBe(false);
  });

  it('sends empty preferences when the last theme change is undone, so it is removed', async () => {
    await mount();

    button('Theme').click();
    choose(field<HTMLSelectElement>('Mode'), 'dark');
    await settle();
    choose(field<HTMLSelectElement>('Mode'), '');
    await settle();

    expect(apply).toHaveBeenLastCalledWith({preferences: {}});
    expect(loadOverrides()).toEqual({});
  });

  it('does not override a switch that is put back to what the app had', async () => {
    await mount();

    button('Sign-in and tokens').click();
    field('Use PKCE').click();

    expect(shadow().querySelector('pre')!.textContent).toContain('enablePKCE: false');

    field('Use PKCE').click();

    expect(button('Apply').disabled).toBe(true);
  });

  it('applies what was stored when it mounts', async () => {
    saveOverrides({scopes: 'openid email'});
    await mount();

    expect(apply).toHaveBeenCalledWith({scopes: 'openid email'});
    expect(field('Scopes').value).toBe('openid email');
  });

  it('applies nothing when it is unmounted straight away', async () => {
    saveOverrides({scopes: 'openid email'});
    unmount = createPanel({adapter: {apply, getConfig: (): DevtoolsConfig => BASE}}, reload);
    unmount();
    await settle();

    expect(apply).not.toHaveBeenCalled();
    expect(document.querySelector('[data-devtools-root]')).toBeNull();
  });

  it('takes other settings as JSON, refusing a client secret and holding back invalid JSON', async () => {
    await mount();

    button('Everything else').click();

    const raw: HTMLTextAreaElement = shadow().getElementById('raw') as HTMLTextAreaElement;

    type(raw, '{"signInOptions": {"prompt": "login"');

    expect(raw.getAttribute('aria-invalid')).toBe('true');
    expect(button('Apply').disabled).toBe(true);

    type(raw, '{"signInOptions": {"prompt": "login"}, "clientSecret": "secret"}');

    expect(raw.getAttribute('aria-invalid')).toBe('false');

    button('Apply and reload').click();
    await settle();

    expect(loadOverrides()).toEqual({signInOptions: {prompt: 'login'}});
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('resets by forgetting every change and starting the SDK again', async () => {
    saveOverrides({scopes: 'openid email'});
    await mount();

    button('Reset to the app’s own').click();
    await settle();

    expect(loadOverrides()).toEqual({});
    expect(clearSession).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reports a failure to apply instead of saying it worked', async () => {
    apply.mockRejectedValueOnce(new Error('Discovery failed'));
    await mount();

    type(field('Scopes'), 'openid email');
    button('Apply').click();
    await settle();

    expect(shadow().querySelector('[role="status"]')!.textContent).toBe('Could not apply: Discovery failed');
    expect(button('Apply').disabled).toBe(false);
  });

  it('with an SDK that keeps its configuration on a server, changes only preferences', async () => {
    saveOverrides({preferences: {theme: {mode: 'dark'}}, scopes: 'openid email'});
    unmount = createPanel(
      {adapter: {apply, clearSession, getConfig: (): DevtoolsConfig => BASE, scope: 'preferences'}, initialOpen: true},
      reload,
    );
    await settle();

    // What was stored for another scope is not applied.
    expect(apply).toHaveBeenCalledWith({preferences: {theme: {mode: 'dark'}}});
    expect(field('Base URL').disabled).toBe(true);
    expect(field('Scopes').value).toBe('openid profile');

    button('Theme').click();

    expect(field<HTMLSelectElement>('Mode').disabled).toBe(false);

    button('Everything else').click();
    type(shadow().getElementById('raw') as HTMLTextAreaElement, '{"baseUrl": "https://other.example"}');

    expect(button('Apply').disabled).toBe(true);

    button('Reset to the app’s own').click();
    await settle();

    // Theme and language are not tied to the session, so it is kept.
    expect(clearSession).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
