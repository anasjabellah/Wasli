import { describe, expect, it } from 'vitest';
import { dashCopy } from './copy';
import { activeEnrollmentCount, ageYears, enrollableClasses, formatProfileDate, initials, nameInitials, profileEvents, scheduleWindow, uniqueSchedules } from './student-profile';

const copy = {
  registered: dashCopy.fr.activityRegistered,
  enrolled: dashCopy.fr.activityEnrolled,
  pickup: dashCopy.fr.activityPickup,
};

describe('student profile', () => {
  it('builds initials and age only from real name and birth data', () => {
    expect(initials('Amina', 'Bennani')).toBe('AB');
    expect(initials('jean', 'luc')).toBe('JL');
    expect(initials('أمينة', 'بناني')).toBe('أب');
    expect(initials(' ', ' ')).toBe('–');
    expect(nameInitials('Salma Bennani')).toBe('SB');
    expect(nameInitials('سلمى بناني')).toBe('سب');
    expect(nameInitials('  ')).toBe('–');
    const today = new Date(2026, 11, 9);
    expect(ageYears('2014-12-09', today)).toBe(12);
    expect(ageYears('2014-12-10', today)).toBe(11);
    expect(ageYears('2027-01-01', today)).toBeNull();
    expect(ageYears('', today)).toBeNull();
    expect(ageYears('2014-02-31', today)).toBeNull();
    expect(formatProfileDate('not-a-date', 'fr')).toBe('not-a-date');
    expect(formatProfileDate('2026-12-09', 'fr')).toContain('2026');
    expect(formatProfileDate('2026-12-09', 'ar').length).toBeGreaterThan(0);
  });

  it('counts active enrollments and hides classes the student already has', () => {
    expect(activeEnrollmentCount([{ status: 'ACTIVE' }, { status: 'ARCHIVED' }, { status: 'ACTIVE' }])).toBe(2);
    expect(activeEnrollmentCount([])).toBe(0);
    const options = [
      { id: 'maths', name: 'Maths', status: 'ACTIVE' },
      { id: 'maths', name: 'Maths', status: 'ACTIVE' },
      { id: 'arabe', name: 'Arabe', status: 'ACTIVE' },
      { id: 'old', name: 'Ancienne', status: 'ARCHIVED' },
    ];
    expect(enrollableClasses(options, ['arabe']).map((option) => option.id)).toEqual(['maths']);
    expect(enrollableClasses(options, ['maths', 'arabe'])).toEqual([]);
  });

  it('keeps schedules that share a weekday when they are different records', () => {
    const slots = [
      { id: 'a', weekday: 'MONDAY', startTime: '16:00', endTime: '17:30', effectiveFrom: '2026-12-08', effectiveUntil: '2026-12-08' },
      { id: 'a', weekday: 'MONDAY', startTime: '16:00', endTime: '17:30', effectiveFrom: '2026-12-08', effectiveUntil: '2026-12-08' },
      { id: 'b', weekday: 'MONDAY', startTime: '16:00', endTime: '17:30', effectiveFrom: '2026-12-10', effectiveUntil: '2026-12-10' },
    ];
    expect(uniqueSchedules(slots).map((slot) => slot.id)).toEqual(['a', 'b']);
    expect(scheduleWindow('2026-12-08', '2026-12-08', 'fr')).toBe(formatProfileDate('2026-12-08', 'fr'));
    expect(scheduleWindow('2026-12-08', '2026-12-10', 'fr')).toContain('–');
    expect(scheduleWindow(null, null, 'ar')).toBeNull();
  });

  it('records registration, each dated enrollment, and pickups without inventing history', () => {
    const none = profileEvents({ id: 'solo', createdAt: '2026-01-02T08:00:00.000Z', classes: [], pickups: [] }, copy, ', ');
    expect(none.map((event) => event.kind)).toEqual(['registered']);

    const one = profileEvents({
      id: 'one',
      createdAt: '2026-01-02T08:00:00.000Z',
      classes: [{ enrollmentId: 'e1', name: 'Maths', enrolledAt: '2026-02-02T08:00:00.000Z' }],
      pickups: [],
    }, copy, ', ');
    expect(one.map((event) => event.title)).toEqual(['Inscrit dans Maths', dashCopy.fr.activityRegistered]);

    const many = profileEvents({
      id: 'many',
      createdAt: '2026-01-01T08:00:00.000Z',
      classes: [
        { enrollmentId: 'e1', name: 'Maths', enrolledAt: '2026-02-01T08:00:00.000Z' },
        { enrollmentId: 'e1', name: 'Maths', enrolledAt: '2026-02-01T08:00:00.000Z' },
        { enrollmentId: 'e2', name: 'Arabe', enrolledAt: null },
        { enrollmentId: 'e3', name: 'Sciences', enrolledAt: '2026-04-01T08:00:00.000Z' },
      ],
      pickups: [
        { id: 'p1', requestedAt: '2026-05-01T16:00:00.000Z', parentName: 'Salma Bennani', className: 'Maths', status: 'HANDED_OVER' },
        { id: 'p2', requestedAt: '2026-03-01T16:00:00.000Z', parentName: 'Karim Bennani', className: null, status: 'CANCELLED' },
      ],
    }, copy, ', ');
    expect(many.map((event) => event.kind)).toEqual(['pickup', 'enrolled', 'pickup', 'enrolled', 'registered']);
    expect(many[0]).toMatchObject({ title: dashCopy.fr.activityPickup, detail: 'Salma Bennani, Maths', status: 'HANDED_OVER' });
    expect(many[3]?.title).toBe('Inscrit dans Maths');
    expect(many.some((event) => event.kind === 'enrolled' && event.title.includes('Arabe'))).toBe(false);
    expect(many.every((event) => event.kind === 'registered' || event.kind === 'enrolled' || event.kind === 'pickup')).toBe(true);

    const arabic = profileEvents({
      id: 'ar',
      createdAt: '',
      classes: [{ enrollmentId: 'e9', name: 'العربية', enrolledAt: '2026-02-01T08:00:00.000Z' }],
      pickups: [{ id: 'p9', requestedAt: '2026-02-02T08:00:00.000Z', parentName: 'سلمى', className: 'العربية', status: 'READY' }],
    }, {
      registered: dashCopy.ar.activityRegistered,
      enrolled: dashCopy.ar.activityEnrolled,
      pickup: dashCopy.ar.activityPickup,
    }, '، ');
    expect(arabic.map((event) => event.kind)).toEqual(['pickup', 'enrolled']);
    expect(arabic[1]?.title).toBe('مسجّل في العربية');
    expect(arabic[0]?.detail).toBe('سلمى، العربية');
    expect(profileEvents({ id: 'empty', createdAt: '', classes: [], pickups: [] }, copy, ', ')).toEqual([]);
  });
});
