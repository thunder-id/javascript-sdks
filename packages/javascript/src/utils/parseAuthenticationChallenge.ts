// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {AuthenticationChallenge, ServerError} from '../models/api';

/**
 * The error `error` value of a challenge that asks for a more recent sign-in (RFC 9470).
 */
export const INSUFFICIENT_USER_AUTHENTICATION = 'insufficient_user_authentication';

/**
 * The server code that comes with a request for a more recent sign-in.
 */
export const RECENT_AUTHENTICATION_REQUIRED_CODE = 'AUTH-4011';

const toMaxAge = (value: string | undefined): number | undefined => {
  if (value === undefined || !/^\d+$/.test(value.trim())) {
    return undefined;
  }

  return Number(value.trim());
};

/**
 * Splits a `WWW-Authenticate` value into challenges and their parameters (RFC 9110 section 11.6.1), so a
 * scheme name inside a quoted value is not read as a challenge.
 */
class ChallengeScanner {
  private index = 0;

  constructor(private readonly text: string) {}

  /** The parameters of the first `Bearer` challenge, with quoted values unquoted; `undefined` without one. */
  bearerParameters(): Record<string, string> | undefined {
    for (let scheme: string | undefined = this.token(); scheme !== undefined; scheme = this.token()) {
      if (scheme.toLowerCase() === 'bearer') {
        return this.parameters();
      }
      if (!this.skipToken68()) {
        this.parameters();
      }
    }

    return undefined;
  }

  private get current(): string | undefined {
    return this.index < this.text.length ? this.text[this.index] : undefined;
  }

  private skip(chars: string): void {
    while (this.current !== undefined && chars.includes(this.current)) {
      this.index += 1;
    }
  }

  /** The next token (a scheme or a parameter name), skipping separators before it. */
  private token(): string | undefined {
    this.skip(' \t,');
    const start: number = this.index;
    while (this.current !== undefined && !' \t,="'.includes(this.current)) {
      this.index += 1;
    }

    return this.index > start ? this.text.slice(start, this.index) : undefined;
  }

  /** Skips a token68 credential (`Negotiate YWJjZA==`); false, with the index unchanged, when parameters follow. */
  private skipToken68(): boolean {
    const mark: number = this.index;
    this.skip(' \t');
    const start: number = this.index;
    while (this.current !== undefined && /[A-Za-z0-9\-._~+/]/.test(this.current)) {
      this.index += 1;
    }
    const hasValue: boolean = this.index > start;
    this.skip('=');
    this.skip(' \t');
    if (hasValue && (this.current === undefined || this.current === ',')) {
      return true;
    }
    this.index = mark;

    return false;
  }

  /** The `name=value` pairs that follow a scheme, stopping before the next scheme. */
  private parameters(): Record<string, string> {
    const result: Record<string, string> = {};
    for (;;) {
      const mark: number = this.index;
      const name: string | undefined = this.token();
      if (name === undefined) {
        return result;
      }
      this.skip(' \t');
      if (this.current !== '=') {
        this.index = mark;

        return result;
      }
      this.index += 1;
      this.skip(' \t');
      const value: string = this.value();
      const key: string = name.toLowerCase();
      if (!(key in result)) {
        result[key] = value;
      }
    }
  }

  private value(): string {
    if (this.current !== '"') {
      return this.token() ?? '';
    }
    this.index += 1;
    let out = '';
    while (this.current !== undefined && this.current !== '"') {
      if (this.current === '\\' && this.index + 1 < this.text.length) {
        this.index += 1;
      }
      out += this.text[this.index];
      this.index += 1;
    }
    this.index += 1;

    return out;
  }
}

/**
 * Reads the `Bearer` challenge from a `WWW-Authenticate` header value.
 */
const parseHeader = (header: string): AuthenticationChallenge | undefined => {
  const params: Record<string, string> | undefined = new ChallengeScanner(header).bearerParameters();

  if (!params) {
    return undefined;
  }

  if (!params['error']) {
    return undefined;
  }

  return {
    error: params['error'],
    ...(params['error_description'] !== undefined && {errorDescription: params['error_description']}),
    ...(toMaxAge(params['max_age']) !== undefined && {maxAge: toMaxAge(params['max_age'])}),
  };
};

/**
 * Reads the challenge of a `401` that asks for a more recent sign-in (RFC 9470).
 *
 * The `WWW-Authenticate` header is read first. When it is missing, for example because a browser
 * does not expose it, a body with the code `AUTH-4011` gives the challenge and its `maxAge` parameter.
 *
 * @param wwwAuthenticate - The response's `WWW-Authenticate` header value, if any.
 * @param serverError - The response's error body, if any.
 * @returns The challenge, or `undefined` when the response carries none.
 * @example
 * ```typescript
 * const challenge = parseAuthenticationChallenge(response.headers.get('www-authenticate'));
 * if (challenge?.error === 'insufficient_user_authentication') {
 *   await signIn({max_age: String(challenge.maxAge ?? 0)});
 * }
 * ```
 */
const parseAuthenticationChallenge = (
  wwwAuthenticate?: string | null,
  serverError?: ServerError,
): AuthenticationChallenge | undefined => {
  const fromHeader: AuthenticationChallenge | undefined = wwwAuthenticate ? parseHeader(wwwAuthenticate) : undefined;

  if (fromHeader) {
    if (fromHeader.maxAge === undefined && serverError?.code === RECENT_AUTHENTICATION_REQUIRED_CODE) {
      const maxAge: number | undefined = toMaxAge(serverError.description?.params?.['maxAge']);

      return maxAge === undefined ? fromHeader : {...fromHeader, maxAge};
    }

    return fromHeader;
  }

  if (serverError?.code === RECENT_AUTHENTICATION_REQUIRED_CODE) {
    const maxAge: number | undefined = toMaxAge(serverError.description?.params?.['maxAge']);

    return {error: INSUFFICIENT_USER_AUTHENTICATION, ...(maxAge !== undefined && {maxAge})};
  }

  return undefined;
};

export default parseAuthenticationChallenge;
