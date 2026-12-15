// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {getVendorPrefix} from '@thunderid/browser';
import sanitizeOverrides from './sanitizeOverrides';
import {DevtoolsConfig} from '../models/devtools';

interface StoredState {
  open?: boolean;
  overrides: DevtoolsConfig;
}

/**
 * The tab's session storage: what is stored lasts across a reload and ends with the tab, and is never
 * shared with another tab or kept on disk the way local storage is.
 */
const getStorage = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

const getKey = (vendor?: string): string => `${getVendorPrefix(vendor)}-devtools`;

const read = (vendor?: string): StoredState => {
  try {
    const raw: string | null | undefined = getStorage()?.getItem(getKey(vendor));
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    if (parsed && typeof parsed === 'object') {
      const {open, overrides} = parsed as {open?: unknown; overrides?: unknown};

      return {open: typeof open === 'boolean' ? open : undefined, overrides: sanitizeOverrides(overrides)};
    }
  } catch {
    // Unreadable or malformed: treated as nothing stored.
  }

  return {overrides: {}};
};

/**
 * @returns Whether the state was stored. Storage can be full or blocked, and the panel still works for
 * this page load, but a change that a reload depends on must not go ahead.
 */
const write = (state: StoredState, vendor?: string): boolean => {
  try {
    const storage: Storage | null = getStorage();

    if (!storage) return false;
    storage.setItem(getKey(vendor), JSON.stringify(state));

    return true;
  } catch {
    return false;
  }
};

export const loadOverrides = (vendor?: string): DevtoolsConfig => read(vendor).overrides;

export const saveOverrides = (overrides: DevtoolsConfig, vendor?: string): boolean =>
  write({...read(vendor), overrides: sanitizeOverrides(overrides)}, vendor);

export const loadOpen = (vendor?: string): boolean | undefined => read(vendor).open;

export const saveOpen = (open: boolean, vendor?: string): void => {
  // Best effort: whether the panel was open is only a convenience.
  write({...read(vendor), open}, vendor);
};

export const clearOverrides = (vendor?: string): boolean => write({...read(vendor), overrides: {}}, vendor);
