// Copyright 2026 The ThunderID Authors
// SPDX-License-Identifier: Apache-2.0

import {
  type I18nBundle,
  type I18nPreferences,
  type I18nTranslations,
  normalizeTranslations,
  substituteTranslationParams,
} from '@thunderid/browser';
import useI18n from './useI18n';

/**
 * A translation function that takes a key and optional named parameters.
 */
export type ComponentTranslate = (key: string, params?: Record<string, string | number>) => string;

/**
 * Builds the translation function for a component that takes its own i18n preferences. A component-level
 * `language` picks the language to translate into, and component-level `bundles` override the provider's strings.
 * Without either, the provider's translator is used as it is.
 *
 * Must be called inside a component that is a descendant of `<ThunderIDProvider>`.
 *
 * @param getPreferences - Returns the component's i18n preferences. Read on every translation, so a change to them
 *   takes effect on the next render.
 * @returns The translation function.
 */
const useComponentTranslation = (getPreferences: () => I18nPreferences | undefined): ComponentTranslate => {
  const {bundles, currentLanguage, fallbackLanguage, t} = useI18n();

  return (key: string, params?: Record<string, string | number>): string => {
    const preferences: I18nPreferences | undefined = getPreferences();

    if (!preferences?.language && !preferences?.bundles) {
      return t(key, params);
    }

    const lookup = (language: string): string | undefined => {
      const componentBundle: I18nBundle | undefined = preferences.bundles?.[language];
      const componentTranslations: I18nTranslations | undefined = componentBundle
        ? normalizeTranslations(
            componentBundle.translations as unknown as Record<string, string | Record<string, string>>,
          )
        : undefined;
      const providerTranslations: I18nTranslations | undefined = bundles.value[language]?.translations;

      return (
        (componentTranslations as unknown as Record<string, string> | undefined)?.[key] ??
        (providerTranslations as unknown as Record<string, string> | undefined)?.[key]
      );
    };

    const language: string = preferences.language ?? currentLanguage.value;
    const translation: string = lookup(language) ?? lookup(preferences.fallbackLanguage ?? fallbackLanguage) ?? key;

    return substituteTranslationParams(translation, params);
  };
};

export default useComponentTranslation;
