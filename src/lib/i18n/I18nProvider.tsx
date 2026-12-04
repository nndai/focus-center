"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  DEFAULT_LOCALE,
  getMessages,
  loadLocale,
  normalizeLocale,
  saveLocale,
} from "./config";
import type { Locale, Messages } from "./types";

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: Messages;
}

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: getMessages(DEFAULT_LOCALE),
});

/**
 * Provides runtime locale state persisted in `localStorage` and typed translation messages.
 */
export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    setLocaleState(loadLocale());
  }, []);

  const t = useMemo(() => getMessages(locale), [locale]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = locale;
    document.title = t.meta.title;
  }, [locale, t.meta.title]);

  const setLocale = useCallback((next: Locale) => {
    const safe = normalizeLocale(next);
    setLocaleState(safe);
    saveLocale(safe);
  }, []);

  const value = useMemo(
    () => ({ locale, setLocale, t }),
    [locale, setLocale, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/**
 * Accesses the active locale, setter, and typed translation dictionary.
 */
export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
