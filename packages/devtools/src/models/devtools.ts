// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * A configuration object as the panel handles it: the SDK's configuration keys, held as plain data.
 */
export type DevtoolsConfig = Record<string, unknown>;

/**
 * How a changed setting reaches the running SDK.
 *
 * - `live`: applied as soon as it changes (theme and language).
 * - `reinitialize`: applied by re-initializing the client, when the developer presses Apply.
 * - `reload`: the session belongs to the old value, so the session is cleared and the page reloaded.
 */
export type DevtoolsApplyMode = 'live' | 'reinitialize' | 'reload';

export type DevtoolsScope = 'all' | 'preferences';

export type DevtoolsFieldControl = 'text' | 'url' | 'select' | 'toggle' | 'color' | 'range';

export interface DevtoolsFieldOption {
  label: string;
  value: string;
}

/**
 * One setting in the panel. The panel is drawn from a list of these, so a configuration key gets a
 * control by being described here.
 */
export interface DevtoolsField {
  apply: DevtoolsApplyMode;
  control: DevtoolsFieldControl;
  /**
   * The value the SDK uses when the key is not set. Shown when neither the app nor the panel sets one.
   */
  defaultValue?: boolean | number | string;
  /**
   * A heading drawn above the field when it starts a group.
   */
  group?: string;
  label: string;
  /**
   * For `range`: the largest value.
   */
  max?: number;
  /**
   * For `range`: the smallest value.
   */
  min?: number;
  /**
   * For `select`.
   */
  options?: DevtoolsFieldOption[];
  /**
   * For `select`: where the options come from when the SDK supplies them. `languages` lists the
   * languages configured for the application, through the adapter's `getLanguages`.
   */
  optionsFrom?: 'languages';
  /**
   * The configuration key, as a dotted path, such as `preferences.theme.mode`.
   */
  path: string;
  placeholder?: string;
  /**
   * For `range`: the unit the stored value carries, such as `px`.
   */
  unit?: string;
}

export interface DevtoolsSection {
  fields: DevtoolsField[];
  id: string;
  label: string;
  note?: string;
}

export interface DevtoolsLanguages {
  /**
   * The language tags configured for the application, such as `en-US`.
   */
  available: string[];
  /**
   * The language the SDK is showing.
   */
  current?: string;
}

/**
 * What the panel needs from the SDK it configures. Each framework SDK supplies one.
 */
export interface DevtoolsAdapter {
  /**
   * Applies configuration on top of what the SDK is running with.
   */
  apply: (overrides: DevtoolsConfig) => Promise<void>;
  /**
   * Clears the local session. Called before a reload that changes which server or client the session
   * belongs to.
   */
  clearSession?: () => Promise<void> | void;
  /**
   * The configuration the SDK is running with.
   */
  getConfig: () => Promise<DevtoolsConfig> | DevtoolsConfig;
  /**
   * The languages configured for the application on the server, the ones the SDK's language switcher
   * offers. Without it, or before they load, only the current language is offered.
   */
  getLanguages?: () => DevtoolsLanguages;
  /**
   * What the SDK can change while the app runs. `all` (the default) is the whole configuration.
   * `preferences` is for an SDK whose configuration lives on a server: only theme and language can
   * change, and every other setting is shown for reference.
   */
  scope?: DevtoolsScope;
}

export interface DevtoolsOptions {
  adapter: DevtoolsAdapter;
  /**
   * Opens the panel on first mount. After that the panel remembers whether it was open.
   */
  initialOpen?: boolean;
  /**
   * The corner the button sits in.
   */
  position?: 'bottom-left' | 'bottom-right';
  /**
   * The SDK's `vendor` value, which namespaces what the panel stores.
   */
  vendor?: string;
}

/**
 * Removes the panel from the page.
 */
export type DevtoolsUnmount = () => void;
