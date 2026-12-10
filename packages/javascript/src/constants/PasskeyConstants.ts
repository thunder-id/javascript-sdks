// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * Constants for the signed-in user's passkeys, shared by every framework SDK's `Passkeys` component.
 */
const PasskeyConstants: {
  NAME_MAX_LENGTH: number;
} = {
  /**
   * The longest passkey name the server accepts. A longer name is refused with `PSK-1016`.
   */
  NAME_MAX_LENGTH: 64,
} as const;

export default PasskeyConstants;
