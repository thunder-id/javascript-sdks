// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * Checks whether this window was opened by a window on the same origin.
 *
 * A popup opened by a relying party on another origin also has an opener; reading that opener's
 * `location` throws, so such a window is reported as `false`.
 *
 * @return `true` if `window.opener` is set and shares this window's origin, otherwise `false`.
 */
const hasSameOriginOpener = (): boolean => {
  const opener: Window | null = window.opener as Window | null;

  try {
    return opener !== null && opener.location.origin === window.location.origin;
  } catch {
    return false;
  }
};

export default hasSameOriginOpener;
