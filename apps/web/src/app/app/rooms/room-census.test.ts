import { describe, expect, it } from 'vitest';
import { roomCensus } from './room-census';

describe('room census', () => {
  it('counts active, inactive, and rooms that already have a timetable slot', () => {
    expect(roomCensus([
      { isActive: true, scheduleCount: 2 },
      { isActive: true, scheduleCount: 0 },
      { isActive: false, scheduleCount: 1 },
      { isActive: false, scheduleCount: 0 },
    ])).toEqual({ total: 4, active: 2, inactive: 2, scheduled: 2 });
  });
});
