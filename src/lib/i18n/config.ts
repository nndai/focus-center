import { enMessages } from "./locales/en";
import { viMessages } from "./locales/vi";
import type { Locale, Messages } from "./types";

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_STORAGE_KEY = "focus_center_locale_v1";

const DICTIONARIES: Record<Locale, Messages> = {
  en: enMessages,
  vi: viMessages,
};

/**
 * Normalizes any unknown locale value into a supported `Locale` (`"en"` by default).
 */
export function normalizeLocale(input: unknown): Locale {
  return input === "vi" ? "vi" : DEFAULT_LOCALE;
}

/**
 * Returns the typed translation dictionary for the given locale.
 */
export function getMessages(locale: Locale): Messages {
  return DICTIONARIES[locale] ?? DICTIONARIES[DEFAULT_LOCALE];
}

/**
 * Loads the persisted locale from `localStorage`, defaulting to `"en"`.
 */
export function loadLocale(): Locale {
  if (typeof window === "undefined") return DEFAULT_LOCALE;
  try {
    return normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return DEFAULT_LOCALE;
  }
}

/**
 * Persists the selected locale to `localStorage`.
 */
export function saveLocale(locale: Locale): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, normalizeLocale(locale));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
