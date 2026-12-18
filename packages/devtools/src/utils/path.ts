// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {DevtoolsConfig} from '../models/devtools';

const UNSAFE_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

export const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && Object.prototype.toString.call(value) === '[object Object]';

export const isSafeKey = (key: string): boolean => !UNSAFE_KEYS.has(key);

/**
 * Reads the value at a dotted path, or `undefined` when any part of the path is missing.
 */
export const getAt = (source: DevtoolsConfig | undefined, path: string): unknown => {
  let current: unknown = source;

  for (const key of path.split('.')) {
    if (!isPlainObject(current) || !isSafeKey(key) || !Object.prototype.hasOwnProperty.call(current, key)) {
      return undefined;
    }
    current = current[key];
  }

  return current;
};

/**
 * Returns a copy of `source` with the value at a dotted path set.
 */
export const setAt = (source: DevtoolsConfig, path: string, value: unknown): DevtoolsConfig => {
  const [key, ...rest] = path.split('.');

  if (!isSafeKey(key)) return source;

  if (rest.length === 0) return {...source, [key]: value};

  const child: unknown = source[key];

  return {...source, [key]: setAt(isPlainObject(child) ? child : {}, rest.join('.'), value)};
};

/**
 * Returns a copy of `source` without the value at a dotted path, and without any object the removal
 * leaves empty.
 */
export const unsetAt = (source: DevtoolsConfig, path: string): DevtoolsConfig => {
  const [key, ...rest] = path.split('.');

  if (!isSafeKey(key) || !Object.prototype.hasOwnProperty.call(source, key)) return source;

  const copy: DevtoolsConfig = {...source};

  if (rest.length === 0) {
    delete copy[key];

    return copy;
  }

  const child: unknown = source[key];

  if (!isPlainObject(child)) return source;

  const nextChild: DevtoolsConfig = unsetAt(child, rest.join('.'));

  if (Object.keys(nextChild).length === 0) {
    delete copy[key];
  } else {
    copy[key] = nextChild;
  }

  return copy;
};

/**
 * Lists every leaf of a configuration object as a dotted path and its value. Arrays are leaves.
 */
export const flatten = (source: DevtoolsConfig, prefix = ''): Record<string, unknown> => {
  const leaves: Record<string, unknown> = {};

  Object.keys(source).forEach((key: string) => {
    const value: unknown = source[key];
    const path: string = prefix ? `${prefix}.${key}` : key;

    if (isPlainObject(value) && Object.keys(value).length > 0) {
      Object.assign(leaves, flatten(value, path));
    } else {
      leaves[path] = value;
    }
  });

  return leaves;
};
