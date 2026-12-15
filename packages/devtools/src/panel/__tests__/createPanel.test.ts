// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {Mock} from 'vitest';
import {DevtoolsAdapter, DevtoolsConfig, DevtoolsLanguages, DevtoolsUnmount} from '../../models/devtools';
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

  describe('applying', () => {
    const status = (): string => shadow().querySelector('[role="status"]')!.textContent;

    const raw = (text: string): void => {
      button('Everything else').click();
      type(shadow().querySelector<HTMLTextAreaElement>('#raw')!, text);
    };

    it('records what was sent, so an edit made while it applies stays pending', async () => {
      let finish: () => void = () => undefined;

      apply.mockImplementationOnce(
        () =>
          new Promise<void>((resolve: () => void) => {
            finish = resolve;
          }),
      );
      await mount();

      type(field('Scopes'), 'openid email');
      button('Apply').click();
      await settle();
      type(field('Scopes'), 'openid phone');
      finish();
      await settle();

      expect(apply).toHaveBeenCalledTimes(1);
      expect(apply).toHaveBeenCalledWith({scopes: 'openid email'});
      expect(loadOverrides()).toEqual({scopes: 'openid email'});
      expect(button('Apply').disabled).toBe(false);
    });

    it('sends the app’s own value back when an applied change is undone', async () => {
      await mount();

      type(field('Scopes'), 'openid email');
      button('Apply').click();
      await settle();
      type(field('Scopes'), 'openid profile');
      button('Apply').click();
      await settle();

      expect(apply).toHaveBeenLastCalledWith({scopes: ['openid', 'profile']});
      expect(loadOverrides()).toEqual({});
    });

    it('reloads to undo a change to a setting the app never set', async () => {
      await mount();

      type(field('After sign-in URL'), 'https://app.test/home');
      button('Apply').click();
      await settle();
      type(field('After sign-in URL'), '');

      expect(button('Apply and reload')).toBeDefined();
    });

    it('keeps stored changes pending when the SDK does not take them at mount, so Apply can retry', async () => {
      saveOverrides({scopes: 'openid email'});
      apply.mockRejectedValueOnce(new Error('Discovery failed'));
      await mount();

      expect(status()).toContain('Could not apply: Discovery failed');
      expect(button('Apply').disabled).toBe(false);

      button('Apply').click();
      await settle();

      expect(apply).toHaveBeenCalledTimes(2);
      expect(button('Apply').disabled).toBe(true);
    });

    it('applies a live change without the preferences still waiting for Apply', async () => {
      await mount();

      raw('{"preferences": {"user": {"fetchUserProfile": false}}}');
      button('Theme').click();
      choose(field<HTMLSelectElement>('Mode'), 'dark');
      await settle();

      expect(apply).toHaveBeenCalledWith({preferences: {theme: {mode: 'dark'}}});
      expect(loadOverrides()).toEqual({preferences: {theme: {mode: 'dark'}}});
      expect(button('Apply').disabled).toBe(false);
    });

    it('applies a theme value entered as JSON without signing out', async () => {
      await mount();

      raw('{"preferences": {"theme": {"overrides": {"colors": {"secondary": {"main": "#123456"}}}}}}');
      button('Apply').click();
      await settle();

      expect(apply).toHaveBeenCalledWith({
        preferences: {theme: {overrides: {colors: {secondary: {main: '#123456'}}}}},
      });
      expect(clearSession).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    });

    it('holds Apply back while an address it refused is in a field, and says why', async () => {
      await mount();

      type(field('Scopes'), 'openid email');
      type(field('Base URL'), 'javascript:alert(1)');

      expect(button('Apply').disabled).toBe(true);
      expect(status()).toBe('Fix the address in Base URL first.');
      expect(shadow().textContent).toContain('Enter an http or https address.');

      // The rejected text survives a switch of section.
      button('Theme').click();
      button('Connection').click();

      expect(field('Base URL').value).toBe('javascript:alert(1)');
    });

    it('takes a path on the app for where the SDK navigates', async () => {
      await mount();

      type(field('After sign-in URL'), '/home');
      type(field('Sign-in page URL'), '//evil.test');

      expect(field('After sign-in URL').getAttribute('aria-invalid')).toBe('false');
      expect(field('Sign-in page URL').getAttribute('aria-invalid')).toBe('true');
      expect(shadow().querySelector('pre')!.textContent).toContain("afterSignInUrl: '/home'");
    });

    it('keeps JSON that is not valid yet, and its error, across a switch of section', async () => {
      await mount();

      type(field('Scopes'), 'openid email');
      raw('{"tokenRequest": ');
      button('Connection').click();

      expect(button('Apply').disabled).toBe(true);
      expect(status()).toBe('Fix the JSON under Everything else first.');

      button('Everything else').click();

      expect(shadow().querySelector<HTMLTextAreaElement>('#raw')!.value).toBe('{"tokenRequest": ');
    });

    it('does not reload when the changes cannot be kept for the reload', async () => {
      await mount();
      type(field('Client ID'), 'other-app');

      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

      button('Apply and reload').click();
      await settle();
      setItem.mockRestore();

      expect(reload).not.toHaveBeenCalled();
      expect(status()).toContain('Could not keep the changes');
    });

    it('says the code could not be copied when the clipboard is not available', async () => {
      Object.defineProperty(navigator, 'clipboard', {configurable: true, value: undefined});
      await mount();

      type(field('Scopes'), 'openid email');
      button('Copy').click();
      Reflect.deleteProperty(navigator, 'clipboard');

      expect(status()).toBe('Could not copy. Select the code instead.');
    });

    it('with an SDK that keeps its configuration on a server, keeps only theme and language', async () => {
      saveOverrides({preferences: {theme: {mode: 'dark'}, user: {fetchUserProfile: false}}, scopes: 'openid'});
      unmount = createPanel(
        {
          adapter: {apply, clearSession, getConfig: (): DevtoolsConfig => BASE, scope: 'preferences'},
          initialOpen: true,
        },
        reload,
      );
      await settle();

      expect(apply).toHaveBeenCalledWith({preferences: {theme: {mode: 'dark'}}});
      expect(loadOverrides()).toEqual({preferences: {theme: {mode: 'dark'}}});
    });
  });

  describe('languages', () => {
    const mountWith = async (languages: DevtoolsLanguages): Promise<void> => {
      unmount = createPanel(
        {
          adapter: {apply, clearSession, getConfig: (): DevtoolsConfig => BASE, getLanguages: () => languages},
          initialOpen: true,
        },
        reload,
      );
      await settle();
      button('Language').click();
    };

    const options = (select: HTMLSelectElement): string[] =>
      Array.from(select.options).map((option: HTMLOptionElement) => option.value);

    it('offers the languages configured on the server, and applies a choice straight away', async () => {
      await mountWith({available: ['en-US', 'fr-FR'], current: 'en-US'});

      const language: HTMLSelectElement = field<HTMLSelectElement>('Language');

      expect(options(language)).toEqual(['', 'en-US', 'fr-FR']);
      expect(options(field<HTMLSelectElement>('Fallback language'))).toEqual(['', 'en-US', 'fr-FR']);
      expect(shadow().textContent).toContain('The languages configured for this application on the server');

      choose(language, 'fr-FR');
      await settle();

      expect(apply).toHaveBeenCalledWith({preferences: {i18n: {language: 'fr-FR'}}});
    });

    it('offers only the current language until languages are configured, and says so', async () => {
      await mountWith({available: [], current: 'en-US'});

      expect(options(field<HTMLSelectElement>('Language'))).toEqual(['', 'en-US']);
      expect(shadow().textContent).toContain('No languages are configured for this application on the server yet');
    });

    it('keeps showing a language chosen earlier that is no longer configured', async () => {
      saveOverrides({preferences: {i18n: {language: 'ja-JP'}}});
      await mountWith({available: ['en-US'], current: 'en-US'});

      const language: HTMLSelectElement = field<HTMLSelectElement>('Language');

      expect(options(language)).toEqual(['', 'en-US', 'ja-JP']);
      expect(language.value).toBe('ja-JP');
      expect(language.selectedOptions[0].textContent).toContain('(not configured)');
    });
  });
});
