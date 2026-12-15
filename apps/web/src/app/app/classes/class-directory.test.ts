import { describe, expect, it } from 'vitest';
import { classInitials, classRoom, roomNames, schedulePreview, sortSlots, subjectTone, type Course, type Slot } from './class-directory';

const course = (room: string | null): Course => ({
  id: 'class-1',
  name: 'Maths',
  subject: 'Math',
  room,
  status: 'ACTIVE',
  students: [],
  teachers: [],
});

function slot(overrides: Partial<Slot> & Pick<Slot, 'id' | 'weekday'>): Slot {
  return {
    classId: 'class-1',
    startTime: '09:00',
    endTime: '10:00',
    roomName: null,
    ...overrides,
  };
}

describe('class directory', () => {
  it('sorts slots by weekday, then start, end, and id', () => {
    const sorted = sortSlots([
      slot({ id: 'b', weekday: 'MONDAY', startTime: '10:00' }),
      slot({ id: 'c', weekday: 'MONDAY', startTime: '09:00', endTime: '11:00' }),
      slot({ id: 'a', weekday: 'MONDAY', startTime: '09:00', endTime: '10:00' }),
      slot({ id: 'd', weekday: 'SUNDAY' }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('keeps the class room ahead of schedule rooms and ignores blanks', () => {
    const slots = [slot({ id: '1', weekday: 'MONDAY', roomName: ' Lab ' }), slot({ id: '2', weekday: 'TUESDAY', roomName: 'Lab' }), slot({ id: '3', weekday: 'WEDNESDAY', roomName: '  ' })];
    expect(roomNames(course(' Hall '), slots)).toEqual(['Hall', 'Lab']);
    expect(classRoom(course(' Hall '), slots)).toBe('Hall');
    expect(classRoom(course('  '), slots)).toBe('Lab');
    expect(classRoom(course(null), [])).toBeNull();
  });

  it('previews the first three slots and counts the rest', () => {
    const slots = ['a', 'b', 'c', 'd', 'e'].map((id) => slot({ id, weekday: 'MONDAY' }));
    expect(schedulePreview(slots).shown.map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(schedulePreview(slots).rest).toBe(2);
    expect(schedulePreview(slots.slice(0, 3)).rest).toBe(0);
    expect(schedulePreview([]).shown).toEqual([]);
  });

  it('builds two-letter initials and a stable subject tone', () => {
    expect(classInitials('khalid jabellah')).toBe('KJ');
    expect(classInitials('  ')).toBe('·');
    expect(subjectTone('Math')).toBe(subjectTone('Math'));
    expect(subjectTone('Arabic')).toBeGreaterThanOrEqual(0);
    expect(subjectTone('Arabic')).toBeLessThan(6);
  });
});
