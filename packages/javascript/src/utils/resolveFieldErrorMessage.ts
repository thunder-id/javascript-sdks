// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import resolveFlowTemplateLiterals from './resolveFlowTemplateLiterals';
import {TranslationFn} from '../models/translation';
import {ResolveFlowTemplateLiteralsOptions} from '../models/vars';

/**
 * Resolves a server field error message for display.
 *
 * The server sends one of three forms:
 *   - a bare i18n key, such as `validation.pattern.invalid`, which is translated with `t`
 *   - a flow template, such as `{{ t(validation:email.invalid) }}`, which is resolved like other flow text
 *   - literal text, which has no translation, so `t` returns it unchanged
 *
 * Callers keep the raw message and resolve it at display time, so it follows a language change.
 *
 * @param message - The `message` of a server `FieldError`
 * @param options - Resolution context: translation function and optional flow metadata
 * @returns The message to show
 */
export default function resolveFieldErrorMessage<TFn extends TranslationFn = TranslationFn>(
  message: string,
  {t, meta}: ResolveFlowTemplateLiteralsOptions<TFn>,
): string {
  return message.includes('{{') ? resolveFlowTemplateLiterals(message, {meta, t}) : t(message);
}
