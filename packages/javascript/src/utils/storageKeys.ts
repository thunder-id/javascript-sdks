// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import getVendorPrefix from './getVendorPrefix';

// Stands in for the client id of a client that has none, so every key has the same segments.
const NO_CLIENT_ID = '_';

/**
 * The part of a storage key that tells SDK instances apart: the instance id and the client id, such as `0:CONSOLE`.
 * An application without a client id (an embedded flow) is told apart by its application id instead, and one with
 * neither gets `_`, so the segments of every key stay in the same positions.
 */
export const getStorageScope = (instanceId: number | string, clientId?: string, applicationId?: string): string => {
  const client: string | undefined = clientId || applicationId;

  return `${encodeURIComponent(String(instanceId))}:${client ? encodeURIComponent(client) : NO_CLIENT_ID}`;
};

/**
 * Builds a storage key: `<vendor>:<instance>:<client id>:<store>[:<id>]`, such as
 * `thunderid:0:CONSOLE:session:<session id>`. Segments are separated by `:`, the namespace separator of Redis and
 * similar stores, and named in kebab case, like the session cookies (`thunderid-session`,
 * `thunderid-session-state`). The id is URI-encoded, so one with a `:` in it cannot shift the segments.
 *
 * @param scope - From {@link getStorageScope}.
 */
export const getStorageKey = (vendor: string | undefined, scope: string, store: string, id?: string): string =>
  `${getVendorPrefix(vendor)}:${scope}:${store}${id ? `:${encodeURIComponent(id)}` : ''}`;
