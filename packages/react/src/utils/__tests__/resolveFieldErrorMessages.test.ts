// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {FlowMetadataResponse} from '@thunderid/browser';
import {describe, expect, it} from 'vitest';
import resolveFieldErrorMessages from '../resolveFieldErrorMessages';

const translations: Record<string, string> = {
  'validation.email.invalid': 'Enter a valid email address.',
  'validation.pattern.invalid': 'This value does not match the required format.',
};
const t = (key: string): string => translations[key] ?? key;
const meta = {application: {name: 'My App'}} as unknown as FlowMetadataResponse;

describe('resolveFieldErrorMessages', (): void => {
  it('translates a bare key', (): void => {
    expect(resolveFieldErrorMessages({username: 'validation.pattern.invalid'}, {t})).toEqual({
      username: 'This value does not match the required format.',
    });
  });

  it('resolves translation and meta templates', (): void => {
    expect(
      resolveFieldErrorMessages(
        {app: 'Not allowed in {{ meta(application.name) }}.', email: '{{ t(validation:email.invalid) }}'},
        {meta, t},
      ),
    ).toEqual({app: 'Not allowed in My App.', email: 'Enter a valid email address.'});
  });

  it('keeps literal text and empty messages as they are', (): void => {
    expect(resolveFieldErrorMessages({mobile: 'Enter the number with the country code.', otp: ''}, {t})).toEqual({
      mobile: 'Enter the number with the country code.',
      otp: '',
    });
  });

  it('returns a new map', (): void => {
    const errors: Record<string, string> = {username: 'validation.pattern.invalid'};

    expect(resolveFieldErrorMessages(errors, {t})).not.toBe(errors);
    expect(errors).toEqual({username: 'validation.pattern.invalid'});
  });
});
