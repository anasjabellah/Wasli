import type { ParentLocale } from '@wasli/shared';

export function formatStamp(iso: string, locale: ParentLocale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const formatted = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-MA' : 'fr-MA', {
    dateStyle: 'short',
    timeStyle: 'short',
    numberingSystem: 'latn',
  }).format(date);
  return locale === 'ar' ? `\u2066${formatted}\u2069` : formatted;
}

export function relationshipLabel(
  value: string,
  labels: { MOTHER: string; FATHER: string; GUARDIAN: string; OTHER: string },
): string {
  if (value === 'MOTHER' || value === 'FATHER' || value === 'GUARDIAN' || value === 'OTHER') {
    return labels[value];
  }
  return value;
}
