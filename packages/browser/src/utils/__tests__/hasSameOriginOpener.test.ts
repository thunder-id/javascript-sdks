// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * @vitest-environment jsdom
 */

import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import hasSameOriginOpener from '../hasSameOriginOpener';

describe('hasSameOriginOpener', () => {
  let originalOpener: Window | null;

  beforeEach(() => {
    originalOpener = window.opener as Window | null;
  });

  afterEach(() => {
    window.opener = originalOpener;
  });

  it('returns false without an opener', () => {
    window.opener = null;
    expect(hasSameOriginOpener()).toBe(false);
  });

  it('returns true for an opener on the same origin', () => {
    window.opener = {location: {origin: window.location.origin}};
    expect(hasSameOriginOpener()).toBe(true);
  });

  it('returns false for an opener on another origin', () => {
    window.opener = {location: {origin: 'https://rp.example.com'}};
    expect(hasSameOriginOpener()).toBe(false);
  });

  it('returns false when reading the opener location throws, as a cross-origin opener does', () => {
    window.opener = {
      get location(): Location {
        throw new DOMException('Blocked a frame with origin from accessing a cross-origin frame.', 'SecurityError');
      },
    };
    expect(hasSameOriginOpener()).toBe(false);
  });
});
