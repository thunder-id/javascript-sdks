// Copyright 2025 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  deepMerge,
  I18nPreferences,
  I18nStorageStrategy,
  I18nBundle,
  I18nTranslations,
  TranslationBundleConstants,
  getDefaultI18nBundles,
  normalizeTranslations,
  getVendorPrefix,
  substituteTranslationParams,
} from '@thunderid/browser';
import {
  computed,
  defineComponent,
  h,
  provide,
  readonly,
  ref,
  watch,
  type Component,
  type ComputedRef,
  type PropType,
  type Ref,
  type SetupContext,
  type VNode,
} from 'vue';
import {I18N_KEY} from '../keys';
import type {I18nContextValue} from '../models/contexts';
import {createVueLogger} from '../utils/logger';

const logger: ReturnType<typeof createVueLogger> = createVueLogger('I18nProvider');

const DEFAULT_URL_PARAM = 'lang';

// ── Storage helpers ──────────────────────────────────────────────────────────

const deriveRootDomain = (hostname: string): string => {
  const parts: string[] = hostname.split('.');
  return parts.length > 1 ? parts.slice(-2).join('.') : hostname;
};

const getCookie = (name: string): string | null => {
  if (typeof document === 'undefined') return null;
  const match: RegExpMatchArray | null = new RegExp(
    `(?:^|; )${name.replace(/([.*+?^${}()|[\]\\])/g, '\\$1')}=([^;]*)`,
  ).exec(document.cookie);
  return match ? decodeURIComponent(match[1]) : null;
};

const setCookie = (name: string, value: string, domain: string): void => {
  if (typeof document === 'undefined') return;
  const maxAge: number = 365 * 24 * 60 * 60;
  const secure: string = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie =
    `${encodeURIComponent(name)}=${encodeURIComponent(value)}` +
    `; Max-Age=${maxAge}` +
    `; Path=/` +
    `; Domain=${domain}` +
    `; SameSite=Lax${secure}`;
};

interface StorageAdapter {
  read: () => string | null;
  write: (language: string) => void;
}

const createStorageAdapter = (strategy: I18nStorageStrategy, key: string, cookieDomain?: string): StorageAdapter => {
  switch (strategy) {
    case 'cookie':
      return {
        read: (): string | null => getCookie(key),
        write: (language: string): void => {
          const domain: string =
            cookieDomain ?? (typeof window !== 'undefined' ? deriveRootDomain(window.location.hostname) : '');
          if (domain) setCookie(key, language, domain);
        },
      };
    case 'localStorage':
      return {
        read: (): string | null => {
          if (typeof window === 'undefined' || !window.localStorage) return null;
          try {
            return window.localStorage.getItem(key);
          } catch {
            return null;
          }
        },
        write: (language: string): void => {
          if (typeof window === 'undefined' || !window.localStorage) return;
          try {
            window.localStorage.setItem(key, language);
          } catch {
            logger.warn('Failed to persist language preference to localStorage.');
          }
        },
      };
    case 'none':
    default:
      return {read: (): null => null, write: (): void => {}};
  }
};

const detectUrlParamLanguage = (paramName: string): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return new URLSearchParams(window.location.search).get(paramName);
  } catch {
    return null;
  }
};

const detectBrowserLanguage = (): string => {
  if (typeof window !== 'undefined' && window.navigator) {
    return window.navigator.language || TranslationBundleConstants.FALLBACK_LOCALE;
  }
  return TranslationBundleConstants.FALLBACK_LOCALE;
};

// ── Component ────────────────────────────────────────────────────────────────

/**
 * I18nProvider manages internationalization state and provides translation
 * functions to child components via `useI18n()`.
 *
 * Language resolution order:
 *   URL param → stored preference → browser language → fallback locale
 *
 * @internal — This provider is mounted automatically by `<ThunderIDProvider>`.
 */
interface I18nProviderProps {
  preferences: I18nPreferences | undefined;
  vendor: string | undefined;
}

const I18nProvider: Component = defineComponent({
  name: 'I18nProvider',
  props: {
    /** i18n preferences passed down from the ThunderIDProvider config. */
    preferences: {default: undefined, type: Object as PropType<I18nPreferences>},
    /**
     * Vendor/brand namespace used to derive the default language storage key
     * (e.g. `${vendor}-i18n-language`). Passed down from the ThunderIDProvider config.
     */
    vendor: {default: undefined, type: String},
  },
  setup(props: I18nProviderProps, {slots}: SetupContext): () => VNode {
    const defaultBundles: Record<string, I18nBundle> = getDefaultI18nBundles();

    const urlParamConfig: string | false =
      props.preferences?.urlParam === undefined ? DEFAULT_URL_PARAM : props.preferences.urlParam;

    // Follows the preferences, so a storage changed after mount (for example through `reInitialize`)
    // is the one a later language change is written to.
    const storageAdapter: ComputedRef<StorageAdapter> = computed((): StorageAdapter => {
      const storageStrategy: I18nStorageStrategy = props.preferences?.storageStrategy ?? 'cookie';
      const storageKey: string = props.preferences?.storageKey ?? `${getVendorPrefix(props.vendor)}-i18n-language`;
      const resolvedCookieDomain: string | undefined =
        storageStrategy === 'cookie'
          ? (props.preferences?.cookieDomain ??
            (typeof window !== 'undefined' ? deriveRootDomain(window.location.hostname) : undefined))
          : undefined;

      return createStorageAdapter(storageStrategy, storageKey, resolvedCookieDomain);
    });
    const storage: StorageAdapter = {
      read: (): string | null => storageAdapter.value.read(),
      write: (language: string): void => storageAdapter.value.write(language),
    };

    // Determine initial language
    const determineInitialLanguage = (): string => {
      if (props.preferences?.language) return props.preferences.language;
      if (urlParamConfig !== false) {
        const urlLanguage: string | null = detectUrlParamLanguage(urlParamConfig);
        if (urlLanguage) {
          storage.write(urlLanguage);
          return urlLanguage;
        }
      }
      const storedLanguage: string | null = storage.read();
      if (storedLanguage) return storedLanguage;
      const browserLanguage: string = detectBrowserLanguage();
      if (browserLanguage) return browserLanguage;
      return props.preferences?.fallbackLanguage || TranslationBundleConstants.FALLBACK_LOCALE;
    };

    const currentLanguage: Ref<string> = ref(determineInitialLanguage());
    const fallbackLanguage: ComputedRef<string> = computed(
      (): string => props.preferences?.fallbackLanguage || TranslationBundleConstants.FALLBACK_LOCALE,
    );

    // Bundles injected at runtime (e.g., from flow metadata translations).
    const injectedBundles: Ref<Record<string, I18nBundle>> = ref({});

    const injectBundles = (newBundles: Record<string, I18nBundle>): void => {
      const mergedBundles: Record<string, I18nBundle> = {...injectedBundles.value};
      Object.entries(newBundles).forEach(([languageKey, bundle]: [key: string, bundle: I18nBundle]): void => {
        const normalizedTranslations: I18nTranslations = normalizeTranslations(
          bundle.translations as unknown as Record<string, string | Record<string, string>>,
        );
        if (mergedBundles[languageKey]) {
          mergedBundles[languageKey] = {
            ...mergedBundles[languageKey],
            translations: deepMerge(mergedBundles[languageKey].translations, normalizedTranslations),
          };
        } else {
          mergedBundles[languageKey] = {...bundle, translations: normalizedTranslations};
        }
      });
      injectedBundles.value = mergedBundles;
    };

    /**
     * Merge bundles: defaults → injected (meta) → prop-provided (highest priority)
     */
    const mergedBundlesComputed: Ref<Record<string, I18nBundle>> = computed<Record<string, I18nBundle>>(() => {
      const merged: Record<string, I18nBundle> = {};

      // 1. Default bundles
      Object.entries(defaultBundles).forEach(([key, bundle]: [key: string, bundle: I18nBundle]): void => {
        const languageKey: string = key.replace('_', '-');
        merged[languageKey] = bundle;
      });

      // 2. Injected bundles (from flow metadata)
      Object.entries(injectedBundles.value).forEach(([key, bundle]: [key: string, bundle: I18nBundle]): void => {
        const normalizedTranslations: I18nTranslations = normalizeTranslations(
          bundle.translations as unknown as Record<string, string | Record<string, string>>,
        );
        if (merged[key]) {
          merged[key] = {
            ...merged[key],
            translations: deepMerge(merged[key].translations, normalizedTranslations),
          };
        } else {
          merged[key] = {...bundle, translations: normalizedTranslations};
        }
      });

      // 3. User-provided bundles (highest priority)
      if (props.preferences?.bundles) {
        Object.entries(props.preferences.bundles).forEach(
          ([key, userBundle]: [key: string, userBundle: I18nBundle]): void => {
            const normalizedTranslations: I18nTranslations = normalizeTranslations(
              userBundle.translations as unknown as Record<string, string | Record<string, string>>,
            );
            if (merged[key]) {
              merged[key] = {
                ...merged[key],
                metadata: userBundle.metadata
                  ? {...merged[key].metadata, ...userBundle.metadata}
                  : merged[key].metadata,
                translations: deepMerge(merged[key].translations, normalizedTranslations),
              };
            } else {
              merged[key] = {...userBundle, translations: normalizedTranslations};
            }
          },
        );
      }

      return merged;
    });

    // Follow a change of the configured language after mount.
    watch(
      () => props.preferences?.language,
      (language: string | undefined): void => {
        if (language) currentLanguage.value = language;
      },
    );

    // Persist language changes to storage
    watch(currentLanguage, (lang: string): void => {
      storage.write(lang);
    });

    const t = (key: string, params?: Record<string, string | number>): string => {
      let translation: string | undefined;

      const currentBundle: I18nBundle | undefined = mergedBundlesComputed.value[currentLanguage.value];
      if (currentBundle?.translations[key]) {
        translation = currentBundle.translations[key];
      }

      if (!translation && currentLanguage.value !== fallbackLanguage.value) {
        const fallbackBundle: I18nBundle | undefined = mergedBundlesComputed.value[fallbackLanguage.value];
        if (fallbackBundle?.translations[key]) {
          translation = fallbackBundle.translations[key];
        }
      }

      if (!translation) {
        translation = key;
      }

      return substituteTranslationParams(translation, params);
    };

    const setLanguage = (language: string): void => {
      if (mergedBundlesComputed.value[language]) {
        currentLanguage.value = language;
      } else {
        logger.warn(
          `Language '${language}' is not available. Available languages: ${Object.keys(
            mergedBundlesComputed.value,
          ).join(', ')}`,
        );
      }
    };

    const context: I18nContextValue = {
      bundles: readonly(mergedBundlesComputed),
      currentLanguage: readonly(currentLanguage),
      get fallbackLanguage(): string {
        return fallbackLanguage.value;
      },
      injectBundles,
      setLanguage,
      t,
    };

    provide(I18N_KEY, context);

    return () => h('div', {style: 'display:contents'}, slots['default']?.());
  },
});

export default I18nProvider;
