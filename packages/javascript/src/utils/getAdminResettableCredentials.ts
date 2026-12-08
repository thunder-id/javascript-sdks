// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {EntityTypeSchema} from '../models/entity-type';

/**
 * Whether an account in this access status cannot be sent a credential reset link. The server refuses the
 * reset for a suspended or expired account; a locked account stays eligible, since a new credential is how
 * it recovers.
 *
 * @param status - The account's effective access status, such as `user.status?.value`. The server also
 * reports `EXPIRED` for an identity whose lifespan has ended.
 */
export const isAdminCredentialResetHeld = (status: string | undefined): boolean =>
  status === 'SUSPENDED' || status === 'EXPIRED';

/**
 * Names of the credentials in a user type's schema that an administrator can send a reset link for. Only a
 * text credential qualifies: the reset flow refuses a number credential.
 *
 * @param schema - The user type's schema.
 * @returns The credential attribute names, in schema order.
 */
const getAdminResettableCredentials = (schema: EntityTypeSchema | undefined): string[] =>
  Object.entries(schema ?? {})
    .filter(([, field]) => field?.type === 'string' && field.credential === true)
    .map(([name]) => name);

export default getAdminResettableCredentials;
