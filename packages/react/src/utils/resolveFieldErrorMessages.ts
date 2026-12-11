// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {FlowMetadataResponse, resolveFieldErrorMessage} from '@thunderid/browser';
import {UseTranslation} from '../hooks/useTranslation';

/**
 * Resolves every message in a field error map for display. A server message can be a bare i18n key,
 * a flow template, or literal text.
 * @param errors - Field errors keyed by field name
 * @param options - The translation function and the flow metadata for `{{ meta(...) }}` templates
 * @returns A new map with the resolved messages
 */
const resolveFieldErrorMessages = (
  errors: Record<string, string>,
  {meta, t}: {meta?: FlowMetadataResponse | null; t: UseTranslation['t']},
): Record<string, string> => {
  const resolved: Record<string, string> = {};
  Object.entries(errors).forEach(([name, message]: [string, string]) => {
    resolved[name] = message ? resolveFieldErrorMessage(message, {meta, t}) : message;
  });
  return resolved;
};

export default resolveFieldErrorMessages;
