// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {DevtoolsFieldOption, DevtoolsSection} from '../models/devtools';

const LANGUAGES: DevtoolsFieldOption[] = [
  {label: 'Not set', value: ''},
  {label: 'English', value: 'en-US'},
  {label: 'Français', value: 'fr-FR'},
  {label: 'हिन्दी', value: 'hi-IN'},
  {label: '日本語', value: 'ja-JP'},
  {label: 'Português (Brasil)', value: 'pt-BR'},
  {label: 'Português (Portugal)', value: 'pt-PT'},
  {label: 'සිංහල', value: 'si-LK'},
  {label: 'தமிழ்', value: 'ta-IN'},
  {label: 'తెలుగు', value: 'te-IN'},
];

/**
 * The settings the panel draws a control for, grouped into its sections. A configuration key with no
 * entry here can still be set, as JSON, in the panel's last section.
 */
const SECTIONS: DevtoolsSection[] = [
  {
    fields: [
      {apply: 'reload', control: 'url', label: 'Base URL', path: 'baseUrl'},
      {apply: 'reload', control: 'text', label: 'Client ID', path: 'clientId'},
      {apply: 'reinitialize', control: 'text', defaultValue: 'openid', label: 'Scopes', path: 'scopes'},
      {
        apply: 'reload',
        control: 'select',
        defaultValue: 'redirect',
        label: 'Sign-in mode',
        options: [
          {label: 'Redirect to the hosted page', value: 'redirect'},
          {label: 'Embedded in this app', value: 'embedded'},
        ],
        path: 'mode',
      },
      {apply: 'reload', control: 'text', label: 'Application ID', path: 'applicationId', placeholder: 'Not set'},
      {
        apply: 'reload',
        control: 'text',
        label: 'Organization handle',
        path: 'organizationHandle',
        placeholder: 'Not set',
      },
      {apply: 'reinitialize', control: 'url', label: 'After sign-in URL', path: 'afterSignInUrl'},
      {apply: 'reinitialize', control: 'url', label: 'After sign-out URL', path: 'afterSignOutUrl'},
      {apply: 'reinitialize', control: 'url', label: 'Sign-in page URL', path: 'signInUrl', placeholder: 'Default'},
      {apply: 'reinitialize', control: 'url', label: 'Sign-up page URL', path: 'signUpUrl', placeholder: 'Default'},
    ],
    id: 'connection',
    label: 'Connection',
  },
  {
    fields: [
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: true,
        group: 'Authorization request',
        label: 'Use PKCE',
        path: 'enablePKCE',
      },
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: false,
        label: 'Push the authorization request',
        path: 'pushedAuthorizationRequests',
      },
      {
        apply: 'reinitialize',
        control: 'select',
        defaultValue: 'query',
        label: 'Response mode',
        options: [
          {label: 'query', value: 'query'},
          {label: 'fragment', value: 'fragment'},
          {label: 'form_post', value: 'form_post'},
        ],
        path: 'responseMode',
      },
      {
        apply: 'reinitialize',
        control: 'select',
        label: 'Prompt',
        options: [
          {label: 'Not set', value: ''},
          {label: 'login', value: 'login'},
          {label: 'consent', value: 'consent'},
          {label: 'none', value: 'none'},
        ],
        path: 'prompt',
      },
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: false,
        group: 'Session',
        label: 'Try silent sign-in before redirecting',
        path: 'session.silentSignIn.beforeRedirect',
      },
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: true,
        group: 'Tokens',
        label: 'Refresh tokens automatically',
        path: 'tokenLifecycle.refreshToken.autoRefresh',
      },
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: true,
        label: 'Validate the ID token',
        path: 'tokenValidation.idToken.validate',
      },
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: true,
        label: 'Validate the issuer',
        path: 'tokenValidation.idToken.validateIssuer',
      },
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: true,
        group: 'Sign-out',
        label: 'Sign out at the identity server too',
        path: 'rpInitiatedLogout',
      },
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: true,
        label: 'Send the ID token as a hint',
        path: 'sendIdTokenInLogoutRequest',
      },
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: false,
        label: 'Revoke tokens on sign-out',
        path: 'tokenLifecycle.revokeToken.revokeOnSignOut',
      },
    ],
    id: 'sign-in',
    label: 'Sign-in and tokens',
  },
  {
    fields: [
      {
        apply: 'live',
        control: 'select',
        label: 'Mode',
        options: [
          {label: 'Not set', value: ''},
          {label: 'Light', value: 'light'},
          {label: 'Dark', value: 'dark'},
          {label: 'Follow the system', value: 'system'},
        ],
        path: 'preferences.theme.mode',
      },
      {
        apply: 'live',
        control: 'select',
        defaultValue: 'ltr',
        label: 'Direction',
        options: [
          {label: 'Left to right', value: 'ltr'},
          {label: 'Right to left', value: 'rtl'},
        ],
        path: 'preferences.theme.direction',
      },
      {
        apply: 'live',
        control: 'color',
        label: 'Primary colour',
        path: 'preferences.theme.overrides.colors.primary.main',
      },
      {
        apply: 'live',
        control: 'color',
        label: 'Text on primary',
        path: 'preferences.theme.overrides.colors.primary.contrastText',
      },
      {
        apply: 'live',
        control: 'range',
        label: 'Corner radius',
        max: 24,
        min: 0,
        path: 'preferences.theme.overrides.borderRadius.medium',
        unit: 'px',
      },
      {
        apply: 'live',
        control: 'text',
        label: 'Font family',
        path: 'preferences.theme.overrides.typography.fontFamily',
        placeholder: 'Default',
      },
    ],
    id: 'theme',
    label: 'Theme',
    note: 'Theme changes apply straight away. Other theme values can be set as JSON under Everything else.',
  },
  {
    fields: [
      {apply: 'live', control: 'select', label: 'Language', options: LANGUAGES, path: 'preferences.i18n.language'},
      {
        apply: 'live',
        control: 'select',
        label: 'Fallback language',
        options: LANGUAGES,
        path: 'preferences.i18n.fallbackLanguage',
      },
      {
        apply: 'live',
        control: 'select',
        defaultValue: 'cookie',
        label: 'Remember the choice in',
        options: [
          {label: 'A cookie', value: 'cookie'},
          {label: 'Local storage', value: 'localStorage'},
          {label: 'Nowhere', value: 'none'},
        ],
        path: 'preferences.i18n.storageStrategy',
      },
    ],
    id: 'language',
    label: 'Language',
    note: 'The languages the SDK ships translations for. Another language needs a bundle from the app.',
  },
  {
    fields: [
      {
        apply: 'reinitialize',
        control: 'toggle',
        defaultValue: true,
        label: 'Discover endpoints from the well-known document',
        path: 'discovery.wellKnown.enabled',
      },
      {
        apply: 'reinitialize',
        control: 'url',
        label: 'Well-known',
        path: 'endpoints.wellKnown',
        placeholder: 'From the base URL',
      },
      {
        apply: 'reinitialize',
        control: 'url',
        label: 'Authorization',
        path: 'endpoints.authorization',
        placeholder: 'Discovered',
      },
      {apply: 'reinitialize', control: 'url', label: 'Token', path: 'endpoints.token', placeholder: 'Discovered'},
      {
        apply: 'reinitialize',
        control: 'url',
        label: 'User info',
        path: 'endpoints.userInfo',
        placeholder: 'Discovered',
      },
      {apply: 'reinitialize', control: 'url', label: 'JWKS', path: 'endpoints.jwks', placeholder: 'Discovered'},
      {
        apply: 'reinitialize',
        control: 'url',
        label: 'End session',
        path: 'endpoints.endSession',
        placeholder: 'Discovered',
      },
    ],
    id: 'endpoints',
    label: 'Endpoints',
    note: 'Any other endpoint can be set as JSON under Everything else.',
  },
];

/**
 * The id of the section that holds settings with no control of their own, edited as JSON.
 */
export const RAW_SECTION_ID = 'everything-else';

export default SECTIONS;
