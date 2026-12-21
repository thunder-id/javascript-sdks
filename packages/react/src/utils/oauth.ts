// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ThunderIDRuntimeError, navigate, getVendorPrefix} from '@thunderid/browser';

/**
 * The `error` a callback is forwarded with when it fails the SDK's own checks, as opposed to an error the
 * identity provider returned.
 */
export const OAUTH_CALLBACK_ERROR = 'callback_error';

/**
 * The session storage key that holds a provider error the callback checked against a state this tab issued, so the
 * sign-in page submits only an error the callback forwarded.
 */
export const getCheckedProviderErrorKey = (vendor?: string): string => `${getVendorPrefix(vendor)}_oauth_checked_error`;

/**
 * Initiates OAuth redirect with CSRF protection.
 * Generates random state, stores return path in sessionStorage, and redirects to OAuth provider.
 *
 * @param redirectURL - OAuth authorization URL from the server
 * @param vendor - Vendor/brand namespace used to prefix the sessionStorage key. Defaults to `'thunderid'`.
 */
export function initiateOAuthRedirect(redirectURL: string, vendor?: string): void {
  const redirectUrlObj: URL = new URL(redirectURL);

  if (redirectUrlObj.protocol !== 'https:' && redirectUrlObj.protocol !== 'http:') {
    throw new ThunderIDRuntimeError(
      'The federated sign-in URL is not an http or https URL.',
      'oauth-redirect-url-invalid-scheme',
      'react',
      'A federated sign-in step can only redirect to an http or https URL.',
    );
  }

  const basePath: string = document.querySelector('base')?.getAttribute('href') || '';
  let returnPath: string = window.location.pathname;

  if (basePath && returnPath.startsWith(basePath)) {
    returnPath = returnPath.slice(basePath.length) || '/';
  }

  const state: string = crypto.randomUUID();

  sessionStorage.setItem(
    `${getVendorPrefix(vendor)}_oauth_${state}`,
    JSON.stringify({
      path: returnPath,
      timestamp: Date.now(),
    }),
  );

  redirectUrlObj.searchParams.set('state', state);

  navigate(redirectUrlObj.toString());
}
