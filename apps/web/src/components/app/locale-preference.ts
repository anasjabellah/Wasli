import type { DashLocale } from './copy';

export const localeStorageKey = 'wasli.dash.locale';

export function parseDashLocale(value: string | null | undefined): DashLocale | null {
  return value === 'ar' || value === 'fr' ? value : null;
}

export function writeLocaleCookie(locale: DashLocale): void {
  document.cookie = `${localeStorageKey}=${locale}; Path=/; SameSite=Lax`;
}

export function applyDocumentLocale(locale: DashLocale): void {
  document.documentElement.lang = locale;
  document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
}
