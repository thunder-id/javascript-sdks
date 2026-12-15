// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * Whether a build mode allows the devtools: any stated mode other than `production`.
 */
export const isDevelopmentMode = (mode: string | undefined): boolean => !!mode && mode !== 'production';

/**
 * Whether the devtools may run. They run only in a build that says it is not a production build:
 * when the build mode cannot be read, they stay off.
 */
const isDevtoolsEnabled = (): boolean => {
  try {
    // Bundlers replace `process.env.NODE_ENV` at build time, which also lets them drop the panel's
    // code from a production bundle. Where nothing replaces it and there is no `process`, reading it
    // throws, and the devtools stay off.
    return isDevelopmentMode(process.env.NODE_ENV);
  } catch {
    return false;
  }
};

export default isDevtoolsEnabled;
