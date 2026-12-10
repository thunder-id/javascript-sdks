// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * Makes every property of `T` optional, at every depth. A property that is not an object (a string,
 * number, boolean, or `any`) keeps its own type, so an index signature such as `[key: string]: any`
 * still accepts plain values.
 */
export type RecursivePartial<T> = {
  [P in keyof T]?: T[P] extends object ? RecursivePartial<T[P]> : T[P];
};
