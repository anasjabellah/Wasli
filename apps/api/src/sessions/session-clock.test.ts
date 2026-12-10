import { describe, expect, it } from 'vitest';
import { calendarDate, zonedDateTime, zonedParts } from './session-clock.js';

describe('center timezone clock', () => {
  it('converts Africa/Casablanca local time without treating it as UTC', () => {
    const instant = zonedDateTime(2026, 11, 13, 16, 0, 'Africa/Casablanca');
    expect(instant.toISOString()).toBe('2026-11-13T15:00:00.000Z');
    expect(zonedParts(instant, 'Africa/Casablanca').weekday).toBe('FRIDAY');
  });

  it('converts a different timezone to a different instant', () => {
    const instant = zonedDateTime(2026, 11, 13, 16, 0, 'America/New_York');
    expect(instant.toISOString()).toBe('2026-11-13T21:00:00.000Z');
    expect(calendarDate(zonedParts(instant, 'America/New_York'))).toBe('2026-11-13');
  });
});
