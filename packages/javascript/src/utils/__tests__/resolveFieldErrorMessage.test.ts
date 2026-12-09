// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {describe, expect, it} from 'vitest';
import {FlowMetadataResponse} from '../../models/flow-meta';
import resolveFieldErrorMessage from '../resolveFieldErrorMessage';

describe('resolveFieldErrorMessage', () => {
  const translations: Record<string, string> = {
    'validation.email.invalid': 'Enter a valid email address.',
    'validation.pattern.invalid': 'This value does not match the required format.',
  };
  // Like the SDK translators, a key with no translation comes back unchanged.
  const t = (key: string): string => translations[key] ?? key;

  it('translates a bare i18n key', () => {
    expect(resolveFieldErrorMessage('validation.pattern.invalid', {t})).toBe(
      'This value does not match the required format.',
    );
  });

  it('resolves a translation template', () => {
    expect(resolveFieldErrorMessage('{{ t(validation:email.invalid) }}', {t})).toBe('Enter a valid email address.');
  });

  it('resolves a meta template', () => {
    const meta = {application: {name: 'My App'}} as unknown as FlowMetadataResponse;

    expect(resolveFieldErrorMessage('Not allowed in {{ meta(application.name) }}.', {meta, t})).toBe(
      'Not allowed in My App.',
    );
  });

  it('keeps literal text as written', () => {
    expect(resolveFieldErrorMessage('Enter the number with the country code.', {t})).toBe(
      'Enter the number with the country code.',
    );
  });
});
