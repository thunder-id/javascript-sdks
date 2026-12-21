// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import thunderIdPlugin from '@thunderid/eslint-plugin';

export default [
  {
    ignores: ['dist/**', 'build/**', 'node_modules/**', 'coverage/**'],
  },
  ...thunderIdPlugin.configs.react,
  {
    // Vue composables share the `use` prefix with React hooks, and are not hooks.
    files: ['src/vue/**', 'src/nuxt/**'],
    rules: {
      'react-hooks/rules-of-hooks': 'off',
    },
  },
];
