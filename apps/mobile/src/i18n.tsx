import { parentCopy, type ParentLocale } from '@wasli/shared';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

const LOCALE_KEY = 'wasli.locale';

type LocaleContextValue = {
  locale: ParentLocale;
  setLocale: (locale: ParentLocale) => void;
  adoptAccountLocale: (locale: ParentLocale) => void;
  toggle: () => void;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<ParentLocale>('fr');
  const [ready, setReady] = useState(false);
  const preference = useRef(false);

  const setLocale = useCallback((next: ParentLocale) => {
    preference.current = true;
    setLocaleState(next);
    void SecureStore.setItemAsync(LOCALE_KEY, next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    SecureStore.getItemAsync(LOCALE_KEY)
      .then((stored) => {
        if (cancelled) {
          return;
        }
        if (stored === 'fr' || stored === 'ar') {
          preference.current = true;
          setLocaleState(stored);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const adoptAccountLocale = useCallback(
    (next: ParentLocale) => {
      if (!ready || preference.current) {
        return;
      }
      setLocale(next);
    },
    [ready, setLocale],
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      adoptAccountLocale,
      toggle: () => setLocale(locale === 'fr' ? 'ar' : 'fr'),
    }),
    [locale, setLocale, adoptAccountLocale],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const value = useContext(LocaleContext);
  if (!value) {
    throw new Error('LocaleProvider is missing');
  }
  return value;
}

export function useCopy() {
  const { locale } = useLocale();
  return parentCopy[locale];
}

export function useDirection() {
  const { locale } = useLocale();
  const isRtl = locale === 'ar';
  return {
    isRtl,
    screen: { direction: isRtl ? 'rtl' : 'ltr' } as const,
    text: {
      writingDirection: isRtl ? 'rtl' : 'ltr',
      textAlign: isRtl ? 'right' : 'left',
    } as const,
    row: { flexDirection: isRtl ? 'row-reverse' : 'row' } as const,
  };
}
