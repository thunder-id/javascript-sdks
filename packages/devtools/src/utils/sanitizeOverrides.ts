// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {isPlainObject, isSafeKey} from './path';
import {DevtoolsConfig} from '../models/devtools';

/**
 * Keys the panel never accepts. A client secret has no place in a browser, and the rest are code or
 * identity the application owns: they cannot be meaningfully supplied as stored data.
 */
const REFUSED_KEYS: ReadonlySet<string> = new Set([
  'clientSecret',
  'sessionSecret',
  'storage',
  'http',
  'extensions',
  'components',
  'instanceId',
  'vendor',
]);

/**
 * A secret, wherever it sits, such as a `client_secret` among token request parameters.
 */
const SECRET_KEY = /secret|password/i;

/**
 * Where the SDK navigates within the app, which also takes a path on the app's own origin.
 */
export const RELATIVE_URL_KEYS: ReadonlySet<string> = new Set([
  'afterSignInUrl',
  'afterSignOutUrl',
  'signInUrl',
  'signUpUrl',
]);

const URL_KEY = /(url|uri)$/i;

export const isHttpUrl = (value: string): boolean => {
  try {
    const {protocol} = new URL(value);

    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * A path on the app's own origin, such as `/signin`. A protocol-relative `//host` names another
 * origin, so it is not one.
 */
export const isSameOriginPath = (value: string): boolean => /^\/(?![/\\])/.test(value);

const isUrlValue = (key: string, parents: string[]): boolean =>
  URL_KEY.test(key) || parents[parents.length - 1] === 'endpoints' || key === 'allowedExternalUrls';

const isAllowedUrl = (value: string, key: string, parents: string[]): boolean =>
  isHttpUrl(value) || (parents.length === 0 && RELATIVE_URL_KEYS.has(key) && isSameOriginPath(value));

const sanitizeValue = (value: unknown, key: string, parents: string[]): unknown => {
  if (typeof value === 'string') {
    return isUrlValue(key, parents) && !isAllowedUrl(value, key, parents) ? undefined : value;
  }

  if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) return value;

  if (Array.isArray(value)) {
    return value
      .map((item: unknown) => sanitizeValue(item, key, parents))
      .filter((item: unknown) => item !== undefined);
  }

  if (isPlainObject(value)) {
    const result: DevtoolsConfig = {};

    Object.keys(value).forEach((childKey: string) => {
      // A dotted key would read as a path once flattened, so it could shadow another setting.
      if (!isSafeKey(childKey) || childKey.includes('.') || SECRET_KEY.test(childKey)) return;
      if (parents.length === 0 && key === '' && REFUSED_KEYS.has(childKey)) return;

      const child: unknown = sanitizeValue(value[childKey], childKey, key === '' ? [] : [...parents, key]);

      if (child !== undefined) result[childKey] = child;
    });

    return result;
  }

  return undefined;
};

/**
 * Reduces untrusted data, such as what was read from storage or typed as JSON, to configuration the
 * panel is willing to apply: plain data only, no refused key, no secret at any depth, and every URL an
 * `http:` or `https:` one, or a path on the app's own origin where the SDK navigates within the app.
 */
const sanitizeOverrides = (value: unknown): DevtoolsConfig => {
  if (!isPlainObject(value)) return {};

  return sanitizeValue(value, '', []) as DevtoolsConfig;
};

export default sanitizeOverrides;
