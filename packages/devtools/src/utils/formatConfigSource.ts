// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {isPlainObject} from './path';
import {DevtoolsConfig} from '../models/devtools';

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

const formatValue = (value: unknown, indent: string): string => {
  if (Array.isArray(value)) {
    return `[${value.map((item: unknown) => formatValue(item, indent)).join(', ')}]`;
  }

  if (isPlainObject(value)) {
    const keys: string[] = Object.keys(value);

    if (keys.length === 0) return '{}';

    const inner = `${indent}  `;
    const lines: string[] = keys.map(
      (key: string) =>
        `${inner}${IDENTIFIER.test(key) ? key : JSON.stringify(key)}: ${formatValue(value[key], inner)},`,
    );

    return `{\n${lines.join('\n')}\n${indent}}`;
  }

  if (typeof value !== 'string') return String(value);

  // JSON escaping covers backslashes, line breaks and other control characters; only the quotes differ.
  return `'${JSON.stringify(value).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
};

/**
 * Writes the panel's changes as source code a developer can copy into their own configuration.
 */
const formatConfigSource = (overrides: DevtoolsConfig): string =>
  Object.keys(overrides).length === 0 ? '// Nothing changed yet.' : `const config = ${formatValue(overrides, '')};`;

export default formatConfigSource;
