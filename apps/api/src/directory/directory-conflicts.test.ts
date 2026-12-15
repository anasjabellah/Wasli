import { describe, expect, it } from 'vitest';
import { roomScheduleConflict, scheduleConflict, type RoomWindow, type ScheduleWindow } from './directory-conflicts.js';

function window(overrides: Partial<RoomWindow> = {}): RoomWindow {
  return {
    id: 'existing',
    roomId: 'room-1',
    weekday: 'MONDAY',
    startTime: '16:00',
    endTime: '17:30',
    effectiveFrom: '2026-11-01',
    effectiveUntil: '2026-11-30',
    ...overrides,
  };
}

describe('room schedule conflicts', () => {
  const existing = [window()];

  it('rejects the same room when the weekday, time, and dates overlap', () => {
    expect(roomScheduleConflict(window({ id: 'new', startTime: '17:00', endTime: '18:00', effectiveFrom: '2026-11-10', effectiveUntil: '2026-11-20' }), existing)).toBe(true);
  });

  it('allows a session that starts exactly when the other ends', () => {
    expect(roomScheduleConflict(window({ id: 'new', startTime: '17:30', endTime: '18:30' }), existing)).toBe(false);
  });

  it('allows another room, another weekday, and a later date range', () => {
    expect(roomScheduleConflict(window({ id: 'new', roomId: 'room-2', startTime: '17:00', endTime: '18:00' }), existing)).toBe(false);
    expect(roomScheduleConflict(window({ id: 'new', weekday: 'TUESDAY' }), existing)).toBe(false);
    expect(roomScheduleConflict(window({ id: 'new', effectiveFrom: '2026-12-01', effectiveUntil: '2026-12-15' }), existing)).toBe(false);
  });

  it('treats a missing end date as an open range and ignores the schedule being updated', () => {
    const open = [window({ effectiveUntil: null })];
    expect(roomScheduleConflict(window({ id: 'new', effectiveFrom: '2027-01-01', effectiveUntil: null }), open)).toBe(true);
    expect(roomScheduleConflict(window({ id: 'existing', startTime: '17:00', endTime: '18:00' }), existing)).toBe(false);
  });
});

function schedule(overrides: Partial<ScheduleWindow> = {}): ScheduleWindow {
  return {
    id: 'existing',
    classId: 'class-1',
    weekday: 'MONDAY',
    startTime: '16:00',
    endTime: '17:30',
    effectiveFrom: '2026-11-01',
    effectiveUntil: '2026-11-30',
    teacherIds: ['teacher-1'],
    ...overrides,
  };
}

describe('schedule conflicts', () => {
  const existing = [schedule()];
  const overlap = { id: 'new', startTime: '17:00', endTime: '18:00', effectiveFrom: '2026-11-10', effectiveUntil: '2026-11-20' };

  it('returns class before teacher when the same class overlaps', () => {
    expect(scheduleConflict(schedule({ ...overlap, teacherIds: ['teacher-2'] }), existing)).toBe('class');
    expect(scheduleConflict(schedule({ ...overlap, teacherIds: ['teacher-1'] }), existing)).toBe('class');
  });

  it('returns teacher when a different class shares a teacher', () => {
    expect(scheduleConflict(schedule({ ...overlap, classId: 'class-2', teacherIds: ['teacher-1'] }), existing)).toBe('teacher');
    expect(scheduleConflict(schedule({ ...overlap, classId: 'class-2', teacherIds: ['teacher-9', 'teacher-1'] }), existing)).toBe('teacher');
  });

  it('ignores the schedule being updated, adjacent times, another weekday, and a later date range', () => {
    expect(scheduleConflict(schedule({ ...overlap, id: 'existing' }), existing)).toBeNull();
    expect(scheduleConflict(schedule({ ...overlap, startTime: '17:30', endTime: '18:30' }), existing)).toBeNull();
    expect(scheduleConflict(schedule({ ...overlap, weekday: 'TUESDAY' }), existing)).toBeNull();
    expect(scheduleConflict(schedule({ ...overlap, effectiveFrom: '2026-12-01', effectiveUntil: '2026-12-15' }), existing)).toBeNull();
  });

  it('treats a missing end date as an open range', () => {
    const open = [schedule({ effectiveUntil: null })];
    expect(scheduleConflict(schedule({ ...overlap, effectiveFrom: '2027-01-01', effectiveUntil: null }), open)).toBe('class');
    expect(scheduleConflict(schedule({ ...overlap, effectiveFrom: '2026-10-01', effectiveUntil: '2026-10-31' }), open)).toBeNull();
  });
});
