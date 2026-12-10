import { describe, expect, it } from 'vitest';
import { dashCopy } from './copy';
import { staffFeedback } from './feedback';
import { addDays, dayNumber, displayName, entryTone, mondayOf, occursOn, teacherLabel, timetableStats, weekDates, weekdayOf, weekLabel } from './schedule-board';
import type { ApiError } from '@/lib/api';

const span = {
  weekday: 'MONDAY',
  effectiveFrom: '2026-12-07',
  effectiveUntil: '2026-12-20',
};

describe('schedule week', () => {
  it('starts the week on Monday and keeps each weekday on its date', () => {
    expect(mondayOf('2026-12-09')).toBe('2026-12-07');
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
    expect(weekdayOf('2026-12-09')).toBe('WEDNESDAY');
    const days = weekDates('2026-12-07');
    expect(days.map((day) => day.weekday)).toEqual(['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']);
    expect(days[0]?.date).toBe('2026-12-07');
    expect(days[6]?.date).toBe('2026-12-13');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayNumber('2026-12-07')).toBe('7');
    expect(weekLabel('2026-12-07', 'fr')).toContain('–');
    expect(weekLabel('2026-12-07', 'ar').length).toBeGreaterThan(4);
  });

  it('shows a recurring slot only on its weekday and inside its dates', () => {
    expect(occursOn(span, 'MONDAY', '2026-12-07')).toBe(true);
    expect(occursOn(span, 'MONDAY', '2026-12-14')).toBe(true);
    expect(occursOn(span, 'TUESDAY', '2026-12-08')).toBe(false);
    expect(occursOn(span, 'MONDAY', '2026-11-30')).toBe(false);
    expect(occursOn(span, 'MONDAY', '2026-12-21')).toBe(false);
    expect(occursOn({ ...span, effectiveUntil: null }, 'MONDAY', '2027-03-01')).toBe(true);
  });

  it('keeps missing teacher and room assignments readable', () => {
    expect(displayName(null, dashCopy.fr.noRoomOnSlot)).toBe(dashCopy.fr.noRoomOnSlot);
    expect(displayName('  ', dashCopy.fr.noRoomOnSlot)).toBe(dashCopy.fr.noRoomOnSlot);
    expect(displayName('undefined', dashCopy.ar.noRoomOnSlot)).toBe(dashCopy.ar.noRoomOnSlot);
    expect(displayName('Salle 2', dashCopy.fr.noRoomOnSlot)).toBe('Salle 2');
    expect(teacherLabel([' ', 'null'], dashCopy.fr.noTeacherOnSlot, ', ')).toBe(dashCopy.fr.noTeacherOnSlot);
    expect(teacherLabel(['Karim Idrissi', 'Sara Alami'], dashCopy.fr.noTeacherOnSlot, ', ')).toBe('Karim Idrissi, Sara Alami');
    expect(entryTone('class-a')).toBe(entryTone('class-a'));
    expect(timetableStats([
      { subject: 'Mathématiques', teachers: ['Karim Idrissi'], roomName: 'Salle 2' },
      { subject: ' Mathématiques ', teachers: ['Karim Idrissi', 'Sara Alami'], roomName: 'Salle 2' },
      { subject: ' ', teachers: ['null'], roomName: null },
    ])).toEqual({ slots: 3, subjects: 1, teachers: 2, rooms: 1 });
  });

  it('names the class, teacher, or room that conflicts', () => {
    const room = new Error('Cette salle est déjà occupée pendant ce créneau.') as ApiError;
    room.code = 'ROOM_SCHEDULE_CONFLICT';
    const course = new Error('Cet horaire chevauche un autre créneau de la classe.') as ApiError;
    course.code = 'SCHEDULE_CONFLICT';
    const teacher = new Error('Un enseignant de cette classe a déjà un créneau à cette heure.') as ApiError;
    teacher.code = 'SCHEDULE_CONFLICT';
    expect(staffFeedback(room, dashCopy.fr)).toBe(dashCopy.fr.toastRoom);
    expect(staffFeedback(course, dashCopy.fr)).toBe(dashCopy.fr.toastScheduleClass);
    expect(staffFeedback(course, dashCopy.ar)).toBe(dashCopy.ar.toastScheduleClass);
    expect(staffFeedback(teacher, dashCopy.fr)).toBe(dashCopy.fr.toastScheduleTeacher);
    expect(staffFeedback(teacher, dashCopy.ar)).toBe(dashCopy.ar.toastScheduleTeacher);
  });
});
