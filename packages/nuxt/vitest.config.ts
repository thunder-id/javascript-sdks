// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {defineConfig} from 'vitest/config';

export default defineConfig({
  define: {
    // Unset, as outside a Nuxt build, unless a test stubs the global to run the browser-only code.
    'import.meta.client': 'globalThis.__NUXT_CLIENT__',
  },
  resolve: {
    alias: {
      // Provide a bare-minimum #app alias so unit tests that import from it
      // can be mocked with vi.mock('#app', ...) without a Nuxt dev-server.
      '#app': new URL('./tests/__mocks__/nuxt-app.ts', import.meta.url).pathname,
    },
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/**/*.test.ts'],
  },
});
