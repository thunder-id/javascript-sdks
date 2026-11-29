// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import type {ServerSessionOptions, Storage} from '@thunderid/node';

const options: ServerSessionOptions = {};

/**
 * Where sessions are kept, if the application configured `thunderid.storage`, and how their keys are namespaced.
 */
export function getServerSessionOptions(): ServerSessionOptions {
  return options;
}

/**
 * Keeps sessions in the given storage. The server plugin calls this at startup with the Nitro storage mount that
 * `thunderid.storage` names for sessions.
 */
export function setServerStorage(storage: Storage | undefined, scope?: string, vendor?: string): void {
  options.storage = storage;
  options.scope = scope;
  options.vendor = vendor;
}
