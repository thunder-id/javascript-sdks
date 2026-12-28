// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {deepMerge} from '@thunderid/browser';
import isDevtoolsEnabled from './utils/isDevtoolsEnabled';
import {loadOverrides} from './utils/overridesStore';

/**
 * Returns the configuration with the changes made in the devtools panel applied on top, so the SDK
 * starts with them instead of picking them up after its first initialization. In a production build
 * the configuration is returned as it was given.
 *
 * @example
 * ```tsx
 * <ThunderIDProvider {...applyDevtoolsOverrides(config)}>
 * ```
 */
const applyDevtoolsOverrides = <T extends object>(config: T): T => {
  if (!isDevtoolsEnabled()) return config;

  const vendor: unknown = Reflect.get(config, 'vendor');
  const overrides: Record<string, unknown> = loadOverrides(typeof vendor === 'string' ? vendor : undefined);

  return Object.keys(overrides).length === 0 ? config : (deepMerge(config as Record<string, unknown>, overrides) as T);
};

export default applyDevtoolsOverrides;
