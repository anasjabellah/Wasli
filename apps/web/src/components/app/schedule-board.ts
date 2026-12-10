export const weekdays = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'] as const;
export type Weekday = (typeof weekdays)[number];

export type ScheduleSpan = {
  weekday: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
};

export function localISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function parseISODate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  date.setDate(date.getDate() + days);
  return localISODate(date);
}

export function mondayOf(iso: string): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  const offset = date.getDay() === 0 ? 6 : date.getDay() - 1;
  date.setDate(date.getDate() - offset);
  return localISODate(date);
}

export function weekdayOf(iso: string): Weekday {
  const date = parseISODate(iso);
  if (!date) return 'MONDAY';
  return weekdays[(date.getDay() + 6) % 7] ?? 'MONDAY';
}

export function weekDates(monday: string): { weekday: Weekday; date: string }[] {
  return weekdays.map((weekday, index) => ({ weekday, date: addDays(monday, index) }));
}

export function occursOn(entry: ScheduleSpan, weekday: string, date: string): boolean {
  if (entry.weekday !== weekday) return false;
  if (!entry.effectiveFrom || entry.effectiveFrom > date) return false;
  if (entry.effectiveUntil && entry.effectiveUntil < date) return false;
  return true;
}

export function weekLabel(monday: string, locale: 'fr' | 'ar'): string {
  const start = parseISODate(monday);
  const end = parseISODate(addDays(monday, 6));
  if (!start || !end) return monday;
  const tag = locale === 'ar' ? 'ar-MA' : 'fr-MA';
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  const startText = start.toLocaleDateString(tag, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'long' });
  const endText = end.toLocaleDateString(tag, { day: 'numeric', month: 'long', year: 'numeric' });
  return `${startText} – ${endText}`;
}

export function dayNumber(iso: string): string {
  return String(Number(iso.slice(8, 10)) || iso.slice(8, 10));
}

export function weekdayShort(iso: string, locale: 'fr' | 'ar'): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  return date.toLocaleDateString(locale === 'ar' ? 'ar-MA' : 'fr-MA', { weekday: 'short' });
}

export function entryTone(classId: string): 0 | 1 | 2 | 3 {
  let hash = 0;
  for (const char of classId) hash = (hash + char.charCodeAt(0)) % 4;
  return hash as 0 | 1 | 2 | 3;
}

export function displayName(value: string | null | undefined, fallback: string): string {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return fallback;
  return trimmed;
}

export function dayHeading(iso: string, locale: 'fr' | 'ar'): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  return date.toLocaleDateString(locale === 'ar' ? 'ar-MA' : 'fr-MA', { day: 'numeric', month: 'long' });
}

export function timetableStats(rows: readonly { subject: string | null; teachers: readonly string[]; roomName: string | null }[]): {
  slots: number;
  subjects: number;
  teachers: number;
  rooms: number;
} {
  const subjects = new Set<string>();
  const teachers = new Set<string>();
  const rooms = new Set<string>();
  for (const row of rows) {
    const subject = row.subject?.trim();
    if (subject && subject !== 'undefined' && subject !== 'null') subjects.add(subject);
    for (const name of row.teachers) {
      const clean = name.trim();
      if (clean && clean !== 'undefined' && clean !== 'null') teachers.add(clean);
    }
    const room = row.roomName?.trim();
    if (room && room !== 'undefined' && room !== 'null') rooms.add(room);
  }
  return { slots: rows.length, subjects: subjects.size, teachers: teachers.size, rooms: rooms.size };
}

export function teacherLabel(names: readonly string[], fallback: string, separator: string): string {
  const clean = names.map((name) => name.trim()).filter((name) => name && name !== 'undefined' && name !== 'null');
  return clean.length > 0 ? clean.join(separator) : fallback;
}
