// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {SelfFlows} from '../api/account/getUsersMeMeta';
import AttributeVerificationConstants from '../constants/AttributeVerificationConstants';

/**
 * Picks the handle of the `SELF` flow that verifies one of the signed-in user's attributes: the
 * handle the app names, else the one the server names in `GET /users/me/meta` (`flows`), else the
 * server's shipped `default-self-attribute-verification-flow`.
 *
 * The server leaves the handle out when none is configured, and an app may not have read the
 * metadata at all, so the shipped handle covers both.
 *
 * @param flowHandle - The handle the app names, if any.
 * @param selfFlows - The `flows` object from `GET /users/me/meta`, if it was read.
 * @returns The handle to start the verification flow with.
 * @example
 * ```typescript
 * const handle = resolveAttributeVerificationFlowHandle(props.flowHandle, selfFlows);
 * ```
 */
const resolveAttributeVerificationFlowHandle = (flowHandle?: string | null, selfFlows?: SelfFlows | null): string => {
  if (flowHandle) {
    return flowHandle;
  }

  const configured: unknown = selfFlows?.attributeVerification?.handle;

  return typeof configured === 'string' && configured.length > 0
    ? configured
    : AttributeVerificationConstants.DEFAULT_FLOW_HANDLE;
};

export default resolveAttributeVerificationFlowHandle;
