// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import ThunderIDAPIError from '../errors/ThunderIDAPIError';
import {ManagementRequestConfig} from '../models/api';

/**
 * Describes a single request against a management API resource collection.
 */
export interface ManagementResourceRequest {
  /**
   * Request payload, serialized as JSON.
   */
  body?: unknown;
  /**
   * Collection path segment appended to `baseUrl` when no `url` is given (e.g. `applications`).
   */
  collection: string;
  /**
   * Message prefix used when the server rejects the request.
   */
  failureMessage: string;
  /**
   * Identifier of a single resource. When set, the request targets `{collectionUrl}/{id}`.
   */
  id?: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /**
   * Name of the calling operation, used as the prefix of every error code it raises.
   */
  operation: string;
  /**
   * Query parameters. `undefined` values are omitted.
   */
  query?: Record<string, string | number | undefined>;
  /**
   * Whether a `DELETE` answers with a body to return. Other `DELETE` requests resolve to `undefined`, and so
   * does any `204`.
   */
  returnsBody?: boolean;
  /**
   * Path appended after the resource identifier, for sub-resources such as `members` or
   * `assignments/add`. Requires `id`.
   */
  subPath?: string;
}

/**
 * Rewrites an OAuth 2.0 error body (`{error, error_description}`), which the OAuth endpoints such as
 * dynamic client registration return, into the server's error envelope, so it reaches the caller the
 * same way: `error` as the server's code and `error_description` as its message. Any other body is
 * returned unchanged.
 */
const toServerErrorBody = (body: string): string => {
  try {
    const parsed: unknown = JSON.parse(body);

    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as {error?: unknown}).error === 'string' &&
      (parsed as {code?: unknown}).code === undefined
    ) {
      const {error, error_description: description} = parsed as {error: string; error_description?: unknown};
      const message: string = typeof description === 'string' && description ? description : error;

      return JSON.stringify({code: error, message: {defaultValue: message}});
    }
  } catch {
    // Not JSON: there is no error to rewrite.
  }

  return body;
};

/**
 * Merges the caller's headers over the JSON defaults into a plain object, which is what the SDK's fetchers spread
 * when they attach the access token. The caller's headers may be a plain object, a `Headers` instance or an array
 * of name/value pairs, and a caller header replaces a default of the same name whatever its casing.
 */
const mergeHeaders = (headers: HeadersInit | undefined): Record<string, string> => {
  const merged: Record<string, string> = {Accept: 'application/json', 'Content-Type': 'application/json'};

  if (!headers) {
    return merged;
  }

  const entries: [string, string][] = [];

  if (Array.isArray(headers) || (typeof Headers !== 'undefined' && headers instanceof Headers)) {
    new Headers(headers).forEach((value: string, name: string) => entries.push([name, value]));
  } else {
    entries.push(...Object.entries(headers as Record<string, string>));
  }

  entries.forEach(([name, value]: [string, string]) => {
    Object.keys(merged)
      .filter((existing: string) => existing.toLowerCase() === name.toLowerCase())
      .forEach((existing: string) => delete merged[existing]);
    merged[name] = value;
  });

  return merged;
};

/**
 * Performs a request against a management API resource and maps failures onto
 * {@link ThunderIDAPIError}. HTTP 403 and 404 get their own codes so a caller can tell a missing
 * permission from a missing resource. An OAuth 2.0 error body is carried the same way as the server's
 * error envelope.
 *
 * @returns The parsed JSON body, or `undefined` when the server returns no content.
 */
const requestManagementResource = async <T>(
  {baseUrl, url, fetcher, ...requestConfig}: ManagementRequestConfig,
  {body, collection, failureMessage, id, method, operation, query, returnsBody, subPath}: ManagementResourceRequest,
): Promise<T> => {
  try {
    // eslint-disable-next-line no-new
    new URL((url ?? baseUrl)!);
  } catch (error) {
    throw new ThunderIDAPIError(
      `Invalid URL provided. ${error instanceof Error ? error.message : String(error)}`,
      `${operation}-ValidationError-001`,
      'javascript',
      400,
      'The provided `url` or `baseUrl` path does not adhere to the URL schema.',
    );
  }

  if (id?.trim() === '') {
    throw new ThunderIDAPIError(
      'A resource identifier is required.',
      `${operation}-ValidationError-002`,
      'javascript',
      400,
      'The provided resource identifier is empty.',
    );
  }

  const collectionUrl: string = (url ?? `${baseUrl!.replace(/\/+$/, '')}/${collection}`).replace(/\/+$/, '');
  const itemUrl: string = id === undefined ? collectionUrl : `${collectionUrl}/${encodeURIComponent(id)}`;
  const resourceUrl: string = id !== undefined && subPath ? `${itemUrl}/${subPath}` : itemUrl;

  const searchParams: URLSearchParams = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([key, value]: [string, string | number | undefined]) => {
    if (value !== undefined) {
      searchParams.set(key, String(value));
    }
  });
  const queryString: string = searchParams.toString();
  const resolvedUrl: string = queryString ? `${resourceUrl}?${queryString}` : resourceUrl;

  const requestInit: RequestInit = {
    ...requestConfig,
    headers: mergeHeaders(requestConfig.headers),
    method,
    ...(body !== undefined ? {body: JSON.stringify(body)} : {}),
  };

  const fetchFn: typeof fetch = fetcher ?? fetch;

  try {
    const response: Response = await fetchFn(resolvedUrl, requestInit);

    if (!response?.ok) {
      const errorText: string = toServerErrorBody(await response.text());
      let reason = 'ResponseError';

      if (response.status === 403) {
        reason = 'ForbiddenError';
      } else if (response.status === 404) {
        reason = 'NotFoundError';
      }

      throw new ThunderIDAPIError(
        errorText,
        `${operation}-${reason}-001`,
        'javascript',
        response.status,
        response.statusText,
        failureMessage,
      );
    }

    if (response.status === 204 || (method === 'DELETE' && !returnsBody)) {
      return undefined as T;
    }

    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ThunderIDAPIError) {
      throw error;
    }

    throw new ThunderIDAPIError(
      `Network or parsing error: ${error instanceof Error ? error.message : 'Unknown error'}`,
      `${operation}-NetworkError-001`,
      'javascript',
      0,
      'Network Error',
    );
  }
};

export default requestManagementResource;
