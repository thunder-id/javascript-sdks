// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

/**
 * Entry point for all public APIs of the @thunderid/browser SDK.
 */

// Client
export {default as ThunderIDBrowserClient} from './ThunderIDBrowserClient';
export {default as FetchHttpClient} from './FetchHttpClient';
export {default as BackendClient, BACKEND_REQUEST_HEADER} from './BackendClient';
export {default as BackendHttpClient} from './BackendHttpClient';

// Constants
export {default as Hooks, Hooks as BrowserHooks} from './constants/Hooks';
export * from './constants/SPAConstants';

// Models
export {default as BrowserStorage} from './models/BrowserStorage';
export type {BrowserClientConfig, BrowserAuthConfig} from './models/BrowserConfig';
export type {default as SignInConfig} from './models/SignInConfig';
export type {default as SignOutError} from './models/SignOutError';
export type {SPATokenExchangeConfig} from './models/TokenExchangeConfig';
export type {ThunderIDBrowserConfig} from './models/config';

// Stores
export {default as LocalStore} from './stores/LocalStore';
export {default as SessionStore} from './stores/SessionStore';
export {default as MemoryStore} from './stores/MemoryStore';

// Utils
export {default as SPACryptoUtils} from './utils/SPACryptoUtils';
export {default as SPAUtils} from './utils/SPAUtils';
export {default as SPAHelper} from './utils/SPAHelper';
export {default as AuthenticationHelper} from './utils/AuthenticationHelper';
export {default as hasAuthParamsInUrl} from './utils/hasAuthParamsInUrl';
export {default as hasCalledForThisInstanceInUrl} from './utils/hasCalledForThisInstanceInUrl';
export {default as hasSameOriginOpener} from './utils/hasSameOriginOpener';
export {default as navigate} from './utils/navigate';
export {default as replaceLocation} from './utils/replaceLocation';
export {default as http} from './utils/http';
export {default as createHttpClientFetcher} from './utils/createHttpClientFetcher';
export {default as copyTextToClipboard} from './utils/copyTextToClipboard';
export {getCurrentProjectStorageKey, readCurrentProject, writeCurrentProject} from './utils/currentProjectStorage';
export {default as handleWebAuthnAuthentication} from './utils/handleWebAuthnAuthentication';
export {default as isWebAuthnSupported} from './utils/isWebAuthnSupported';
export {default as signalUnknownPasskey} from './utils/signalUnknownPasskey';
export {default as toPasskeyRegistrationError} from './utils/toPasskeyRegistrationError';
export {default as resolveEmojiUrisInHtml} from './utils/resolveEmojiUrisInHtml';
export {default as isAvatarUri, AVATAR_URI_SCHEME} from './utils/isAvatarUri';
export {default as extractAvatarParamsFromUri} from './utils/extractAvatarParamsFromUri';
export type {AvatarParams, AvatarShape, AvatarVariant} from './utils/extractAvatarParamsFromUri';
export {default as buildAvatarSpec} from './utils/buildAvatarSpec';
export {
  default as generateAvatarDataUri,
  deriveAvatarContent,
  AVATAR_GRADIENT_COUNT,
} from './utils/generateAvatarDataUri';
export {default as pickAnonymousAvatarName} from './utils/pickAnonymousAvatarName';
export {default as pickAnonymousEntityName} from './utils/pickAnonymousEntityName';
export {ANONYMOUS_ANIMAL_ICONS} from './utils/anonymousAnimalIcons.generated';
export type {AnonymousAnimalIcon} from './utils/anonymousAnimalIcons.generated';
export {ANONYMOUS_ENTITY_ICONS} from './utils/anonymousEntityIcons.generated';
export type {AnonymousEntityIcon} from './utils/anonymousEntityIcons.generated';
export {default as placeTooltip} from './utils/placeTooltip';
export type {TooltipPlacement, TooltipPosition} from './utils/placeTooltip';
export {default as resolveLogoUri} from './utils/resolveLogoUri';
export type {ResolvedLogo, ResolvedLogoKind} from './utils/resolveLogoUri';

// Theme
export {detectThemeMode, createClassObserver, createMediaQueryListener} from './theme/themeDetection';
export type {BrowserThemeDetection, MediaQueryListener} from './theme/themeDetection';
export {default as getActiveTheme} from './theme/getActiveTheme';
export {default as normalizeBorderRadius} from './theme/normalizeBorderRadius';

// Re-export everything from the JavaScript SDK
export * from '@thunderid/javascript';
