// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {DevtoolsOptions, DevtoolsUnmount} from './models/devtools';
import createPanel from './panel/createPanel';
import isDevtoolsEnabled from './utils/isDevtoolsEnabled';

/**
 * Adds the devtools button and panel to the page. Does nothing in a production build, on a server,
 * or when the panel is already on the page.
 *
 * @returns A function that removes the panel.
 */
const mountDevtools = (options: DevtoolsOptions): DevtoolsUnmount => {
  if (!isDevtoolsEnabled() || typeof document === 'undefined' || document.querySelector('[data-devtools-root]')) {
    return (): void => undefined;
  }

  return createPanel(options);
};

export default mountDevtools;
