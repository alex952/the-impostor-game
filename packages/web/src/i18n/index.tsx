import { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from '@impostor/shared';
import type { Locale } from '@impostor/shared';
import { messages } from './messages';

export const LOCALE_STORAGE_KEY = 'impostor.locale';

export type Vars = Record<string, string | number>;

function format(template: string, vars?: Vars): string {
  if (vars === undefined) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(vars, name)) return match;
    const value = vars[name];
    if (value === undefined || value === null) return match;
    return String(value);
  });
}

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

interface LocaleProviderProps {
  locale: Locale;
  children: ReactNode;
}

export function LocaleProvider({ locale, children }: LocaleProviderProps): JSX.Element {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

export type Translate = (key: string, vars?: Vars) => string;

export function useT(): Translate {
  const locale = useLocale();
  return (key, vars) => {
    const dict = messages[locale];
    const raw = dict[key] ?? messages[DEFAULT_LOCALE][key] ?? key;
    return format(raw, vars);
  };
}

function isSupportedLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

function readStoredLocale(): Locale | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (raw === null) return null;
    return isSupportedLocale(raw) ? raw : null;
  } catch {
    return null;
  }
}

function deriveFromBrowser(): Locale {
  if (typeof navigator === 'undefined') return DEFAULT_LOCALE;
  const candidates: string[] = [];
  const languages: unknown = navigator.languages;
  if (Array.isArray(languages)) {
    for (const entry of languages) {
      if (typeof entry === 'string') candidates.push(entry);
    }
  }
  if (typeof navigator.language === 'string') {
    candidates.push(navigator.language);
  }
  for (const raw of candidates) {
    if (typeof raw !== 'string' || raw.length === 0) continue;
    const lower = raw.toLowerCase();
    if (lower === 'es' || lower.startsWith('es-') || lower.startsWith('es_')) {
      return 'es-ES';
    }
    if (lower === 'en' || lower.startsWith('en-') || lower.startsWith('en_')) {
      return 'en-GB';
    }
  }
  return DEFAULT_LOCALE;
}

export function pickInitialLocale(): Locale {
  const stored = readStoredLocale();
  if (stored !== null) return stored;
  return deriveFromBrowser();
}

export function persistLocale(locale: Locale): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Storage may be unavailable (private mode, quota). Best-effort persistence.
  }
}
