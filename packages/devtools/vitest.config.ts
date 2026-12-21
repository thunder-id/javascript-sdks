// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {playwright} from '@vitest/browser-playwright';
import {defineConfig} from 'vitest/config';

export default defineConfig({
  // Found up front, so the browser is not reloaded part-way through a run to pre-bundle one of them.
  optimizeDeps: {
    include: ['@testing-library/react', 'react', 'react-dom', 'react-dom/client', 'react/jsx-dev-runtime', 'vue'],
  },
  test: {
    browser: {
      enabled: true,
      headless: true,
      instances: [{browser: 'chromium'}],
      provider: playwright(),
    },
  },
});
