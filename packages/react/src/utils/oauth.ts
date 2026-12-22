// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {ThunderIDRuntimeError, navigate, getVendorPrefix} from '@thunderid/browser';

/**
 * Initiates OAuth redirect with CSRF protection.
 * Stores the return path in sessionStorage under the request's state, and redirects to the OAuth provider.
 * The server checks the state it put in the URL when the callback returns it, so that state is kept. A URL
 * without one gets a random state, which the callback needs to find the return path.
 *
 * @param redirectURL - OAuth authorization URL from the server
 * @param vendor - Vendor/brand namespace used to prefix the sessionStorage key. Defaults to `'thunderid'`.
 * @param callbackPath - Path the callback returns to. Defaults to the current path.
 */
export function initiateOAuthRedirect(redirectURL: string, vendor?: string, callbackPath?: string): void {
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
  let returnPath: string = callbackPath ?? window.location.pathname;

  if (callbackPath === undefined && basePath && returnPath.startsWith(basePath)) {
    returnPath = returnPath.slice(basePath.length) || '/';
  }

  const state: string = redirectUrlObj.searchParams.get('state') || crypto.randomUUID();

  sessionStorage.setItem(
    `${getVendorPrefix(vendor)}_oauth_${state}`,
    JSON.stringify({
      path: returnPath,
      timestamp: Date.now(),
    }),
  );

  if (!redirectUrlObj.searchParams.get('state')) {
    redirectUrlObj.searchParams.set('state', state);
  }

  navigate(redirectUrlObj.toString());
}
