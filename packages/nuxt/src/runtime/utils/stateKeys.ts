// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {getVendorPrefix} from '@thunderid/node';

/**
 * Shared `useState` key for the ThunderID auth state (`ThunderIDAuthState`).
 *
 * Must stay in sync across `runtime/plugins/thunderid.ts`,
 * `runtime/components/ThunderIDRoot.ts`, and
 * `runtime/middleware/defineThunderIDMiddleware.ts` — all three must resolve
 * the same `vendor` (from `useRuntimeConfig().public.thunderid.vendor`) to
 * read/write the same reactive state.
 */
export const getAuthStateKey = (vendor?: string): string => `${getVendorPrefix(vendor)}:auth`;

/**
 * Shared `useState` key for the SSR-hydrated user profile (`UserProfile | null`).
 *
 * Must stay in sync across the same three files as {@link getAuthStateKey}.
 */
export const getUserProfileStateKey = (vendor?: string): string => `${getVendorPrefix(vendor)}:user-profile`;

/**
 * Shared `useState` key for the SSR-hydrated user schema (`Record<string, AttributeSchema> | null`).
 *
 * Must stay in sync across the same three files as {@link getAuthStateKey}.
 */
export const getUserSchemaStateKey = (vendor?: string): string => `${getVendorPrefix(vendor)}:user-schema`;

/**
 * Shared `useState` key for the SSR-hydrated self-service flow handles (`SelfFlows | null`) from
 * the same `/users/me/meta` response as the user schema.
 *
 * Must stay in sync across `runtime/plugins/thunderid.ts` and `runtime/components/ThunderIDRoot.ts`.
 */
export const getSelfFlowsStateKey = (vendor?: string): string => `${getVendorPrefix(vendor)}:self-flows`;

/**
 * Shared `useState` key for the SSR-hydrated flow metadata (`FlowMetadataResponse | null`).
 *
 * Must stay in sync across the same three files as {@link getAuthStateKey}.
 */
export const getFlowMetaStateKey = (vendor?: string): string => `${getVendorPrefix(vendor)}:flow-meta`;

/**
 * Key of the preferences given to `reInitialize`, which the root provider applies on top of the
 * configured ones.
 */
export const getPreferencesOverrideStateKey = (vendor?: string): string =>
  `${getVendorPrefix(vendor)}:preferences-override`;
