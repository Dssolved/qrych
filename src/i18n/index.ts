import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { useEffect } from 'react';
import { initReactI18next, useTranslation } from 'react-i18next';

import { getSettings, type LangPref, useSettings } from '@/lib/settings';

import { en } from './en';
import { ensurePluralRules } from './plural';
import { ru } from './ru';

export type Lang = 'ru' | 'en';

export function resolveLang(pref: LangPref): Lang {
  if (pref !== 'system') return pref;
  // Kazakh and other CIS locales read Russian more often than English
  const code = getLocales()[0]?.languageCode ?? 'ru';
  return code === 'en' ? 'en' : 'ru';
}

ensurePluralRules();

// eslint-disable-next-line import/no-named-as-default-member -- the instance API is the documented one
i18n.use(initReactI18next).init({
  resources: { ru: { translation: ru }, en: { translation: en } },
  lng: resolveLang(getSettings().lang),
  fallbackLng: 'ru',
  interpolation: { escapeValue: false },
});

/** Keeps i18next in sync with the language setting; call once at the root. */
export function useLanguageSync() {
  const { lang } = useSettings();
  useEffect(() => {
    const next = resolveLang(lang);
    // eslint-disable-next-line import/no-named-as-default-member
    if (i18n.language !== next) i18n.changeLanguage(next);
  }, [lang]);
}

export const locale = () => (i18n.language === 'en' ? 'en-US' : 'ru-RU');

/**
 * The locale for date formatters, as a value the component re-renders with: pass it to formatDate
 * and friends so React Compiler recomputes dates when the language changes.
 */
export function useLocale(): string {
  const { i18n: instance } = useTranslation();
  return instance.language === 'en' ? 'en-US' : 'ru-RU';
}

export default i18n;
