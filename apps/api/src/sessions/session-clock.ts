const WEEKDAY_BY_SHORT = {
  Sun: 'SUNDAY',
  Mon: 'MONDAY',
  Tue: 'TUESDAY',
  Wed: 'WEDNESDAY',
  Thu: 'THURSDAY',
  Fri: 'FRIDAY',
  Sat: 'SATURDAY',
} as const;

export type WeekdayName = (typeof WEEKDAY_BY_SHORT)[keyof typeof WEEKDAY_BY_SHORT];

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: WeekdayName;
};

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  const weekday = WEEKDAY_BY_SHORT[parts.weekday as keyof typeof WEEKDAY_BY_SHORT];
  if (!weekday) {
    throw new Error('Unsupported timezone weekday');
  }
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday,
  };
}

export function zonedDateTime(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0));
  const offset = timeZoneOffset(utcGuess, timeZone);
  const adjusted = new Date(utcGuess.getTime() - offset);
  const corrected = timeZoneOffset(adjusted, timeZone);
  return corrected === offset ? adjusted : new Date(utcGuess.getTime() - corrected);
}

export function addCalendarDays(parts: Pick<ZonedParts, 'year' | 'month' | 'day'>, days: number): Pick<ZonedParts, 'year' | 'month' | 'day'> {
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1, day: shifted.getUTCDate() };
}

export function calendarDate(parts: Pick<ZonedParts, 'year' | 'month' | 'day'>): string {
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function dateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function timeZoneOffset(date: Date, timeZone: string): number {
  const parts = zonedParts(date, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  const actual = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes());
  return asUtc - actual;
}
