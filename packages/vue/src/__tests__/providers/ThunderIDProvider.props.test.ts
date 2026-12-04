// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import ThunderIDProvider from '../../providers/ThunderIDProvider';

describe('ThunderIDProvider props', () => {
  const {props} = ThunderIDProvider as unknown as {props: Record<string, {required?: boolean}>};

  // A standard OpenID Connect provider is reached through `endpoints.wellKnown`, with no base URL.
  it('does not require baseUrl', () => {
    expect(props['baseUrl'].required).not.toBe(true);
  });

  // Sign-in from a Vue application is redirect-based, which needs the client ID.
  it('requires clientId', () => {
    expect(props['clientId'].required).toBe(true);
  });
});
