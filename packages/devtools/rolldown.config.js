// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {readFileSync} from 'fs';
import {rolldown} from 'rolldown';

const pkg = JSON.parse(readFileSync('./package.json', 'utf8'));

const external = [
  ...Object.keys(pkg.dependencies || {}),
  ...Object.keys(pkg.peerDependencies || {}),
  'react/jsx-runtime',
];

// One bundle per entry point: the framework-free panel, and the component that mounts it for each SDK.
const entries = [
  {input: 'src/index.ts', out: 'index'},
  // The React components use hooks, so they are marked as client components for the App Router.
  {banner: "'use client';", input: 'src/react/index.ts', out: 'react/index'},
  {banner: "'use client';", input: 'src/nextjs/index.ts', out: 'nextjs/index'},
  {input: 'src/vue/index.ts', out: 'vue/index'},
  {input: 'src/nuxt/index.ts', out: 'nuxt/index'},
];

for (const {banner, input, out} of entries) {
  const options = {external, input, platform: 'browser'};

  const esmBundle = await rolldown(options);
  await esmBundle.write({banner, file: `dist/${out}.js`, format: 'esm', sourcemap: true});
  await esmBundle.close();

  const cjsBundle = await rolldown(options);
  await cjsBundle.write({banner, file: `dist/cjs/${out}.cjs`, format: 'cjs', sourcemap: true});
  await cjsBundle.close();
}
