import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ru, type TranslationDict, type TranslationKey } from './locales/ru';

export type LanguageCode = 'ru' | 'kk' | 'en' | 'tr' | 'es';

export interface LanguageOption {
  readonly code: LanguageCode;
  readonly label: string;
  readonly short: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'ru', label: 'Русский', short: 'RU' },
  { code: 'kk', label: 'Қазақша', short: 'KK' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'tr', label: 'Türkçe', short: 'TR' },
  { code: 'es', label: 'Español', short: 'ES' },
] as const;

export type { TranslationDict, TranslationKey };

export type TranslateFn = (
  key: TranslationKey | (string & {}),
  vars?: Record<string, string | number>,
) => string;

export interface I18nContextValue {
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  t: TranslateFn;
  loadingLang: boolean;
  languages: readonly LanguageOption[];
}

const STORAGE_KEY = 'wifimik_lang';

const SUPPORTED_CODES = new Set<LanguageCode>(['ru', 'kk', 'en', 'tr', 'es']);

const localeCache: Partial<Record<LanguageCode, TranslationDict>> = { ru };

const localeLoaders: Record<Exclude<LanguageCode, 'ru'>, () => Promise<TranslationDict>> = {
  en: () => import('./locales/en').then((m) => m.en),
  kk: () => import('./locales/kk').then((m) => m.kk),
  tr: () => import('./locales/tr').then((m) => m.tr),
  es: () => import('./locales/es').then((m) => m.es),
};

function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return typeof value === 'string' && SUPPORTED_CODES.has(value as LanguageCode);
}

function detectInitialLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'ru';

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isLanguageCode(saved)) return saved;
  } catch {
    // Ignore storage access errors (private mode, restricted iframe, etc.)
  }

  const navLangs =
    typeof navigator !== 'undefined'
      ? [...(navigator.languages ?? []), navigator.language].filter(Boolean)
      : [];

  for (const raw of navLangs) {
    const base = raw.toLowerCase().split('-')[0];
    if (isLanguageCode(base)) return base;
  }

  return 'ru';
}

function formatMessage(
  dict: TranslationDict,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const template =
    (dict as Record<string, string>)[key] ??
    (ru as Record<string, string>)[key] ??
    key;

  if (!vars) return template;

  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

const defaultTranslate: TranslateFn = (key, vars) => formatMessage(ru, key, vars);

const defaultContextValue: I18nContextValue = {
  lang: 'ru',
  setLang: () => {},
  t: defaultTranslate,
  loadingLang: false,
  languages: SUPPORTED_LANGUAGES,
};

const I18nContext = createContext<I18nContextValue>(defaultContextValue);

async function loadLocale(code: LanguageCode): Promise<TranslationDict> {
  const cached = localeCache[code];
  if (cached) return cached;
  if (code === 'ru') return ru;

  const loaded = await localeLoaders[code]();
  localeCache[code] = loaded;
  return loaded;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<LanguageCode>(detectInitialLanguage);
  const [resolved, setResolved] = useState<{ code: LanguageCode; dict: TranslationDict }>(
    () => ({ code: 'ru', dict: ru }),
  );

  const cachedDict = localeCache[lang];
  const dict = cachedDict ?? (resolved.code === lang ? resolved.dict : ru);
  const loadingLang = !cachedDict && resolved.code !== lang;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }

    if (localeCache[lang]) return;

    let cancelled = false;

    loadLocale(lang)
      .then((loaded) => {
        if (!cancelled) {
          setResolved({ code: lang, dict: loaded });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolved({ code: lang, dict: ru });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [lang]);

  const setLang = useCallback((next: LanguageCode) => {
    if (!isLanguageCode(next)) return;
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage access errors
    }
    setLangState(next);
  }, []);

  const t = useCallback<TranslateFn>(
    (key, vars) => formatMessage(dict, key, vars),
    [dict],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      t,
      loadingLang,
      languages: SUPPORTED_LANGUAGES,
    }),
    [lang, setLang, t, loadingLang],
  );

  return createElement(I18nContext.Provider, { value }, children);
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
