// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * Cache keys for session resources. The SDK's reactive wrappers use them to refetch after a revocation, and an
 * application can reuse them as keys in its own data fetching cache.
 */
const SessionQueryKeys: {
  ME_SESSIONS: 'me-sessions';
} = {
  ME_SESSIONS: 'me-sessions',
};

export default SessionQueryKeys;
