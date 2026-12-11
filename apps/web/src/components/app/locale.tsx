'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { dashCopy, type DashLocale, type DashText } from './copy';
import { applyDocumentLocale, localeStorageKey, parseDashLocale, writeLocaleCookie } from './locale-preference';

type DashContextValue = {
  locale: DashLocale;
  text: DashText;
  setLocale: (locale: DashLocale) => void;
};

const DashContext = createContext<DashContextValue | null>(null);

function rememberLocale(locale: DashLocale): void {
  window.sessionStorage.setItem(localeStorageKey, locale);
  writeLocaleCookie(locale);
  applyDocumentLocale(locale);
}

export function DashProvider({ initial, preference, children }: { initial: DashLocale; preference: DashLocale | null; children: ReactNode }) {
  const [locale, setLocaleState] = useState<DashLocale>(preference ?? initial);
  useEffect(() => {
    const stored = parseDashLocale(window.sessionStorage.getItem(localeStorageKey));
    if (stored) {
      rememberLocale(stored);
      setLocaleState(stored);
      return;
    }
    if (preference) {
      window.sessionStorage.setItem(localeStorageKey, preference);
      applyDocumentLocale(preference);
      setLocaleState(preference);
      return;
    }
    applyDocumentLocale(initial);
    setLocaleState(initial);
  }, [initial, preference]);

  const value = useMemo<DashContextValue>(
    () => ({
      locale,
      text: dashCopy[locale],
      setLocale: (next) => {
        rememberLocale(next);
        setLocaleState(next);
      },
    }),
    [locale],
  );

  return <DashContext.Provider value={value}>{children}</DashContext.Provider>;
}

export function useDash(): DashContextValue {
  const value = useContext(DashContext);
  if (!value) {
    return { locale: 'fr', text: dashCopy.fr, setLocale: () => undefined };
  }
  return value;
}
