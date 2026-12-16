import { describe, expect, it } from 'vitest';
import { roomScheduleConflict, scheduleConflict } from '../../directory/directory-conflicts.js';
import { buildQaCatalog, sessionsFor } from './catalog.js';
import { QA_ADMIN_EMAIL, QA_CENTER_SLUG, protectedFixtureEmails, stableId } from './identity.js';

const catalog = buildQaCatalog();
const now = new Date('2026-12-11T15:00:00.000Z');

describe('synthetic QA catalog', () => {
  it('builds the requested volumes and keeps every account in the fixture namespace', () => {
    expect(catalog.center.slug).toBe(QA_CENTER_SLUG);
    expect(catalog.center.id).toBe(stableId('center'));
    expect(catalog.admin.email).toBe(QA_ADMIN_EMAIL);
    expect(catalog.teachers).toHaveLength(12);
    expect(catalog.reception).toHaveLength(3);
    expect(catalog.parents).toHaveLength(40);
    expect(catalog.students).toHaveLength(100);
    expect(catalog.classes).toHaveLength(12);
    expect(catalog.rooms).toHaveLength(6);
    expect(catalog.schedules).toHaveLength(30);
    expect(catalog.pickups).toHaveLength(50);
    expect(catalog.notifications).toHaveLength(30);
    const emails = [catalog.admin, ...catalog.teachers, ...catalog.reception, ...catalog.parents].map((account) => account.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((email) => email.endsWith('@qa-synthetic.wasli.test'))).toBe(true);
    expect(emails.some((email) => protectedFixtureEmails.includes(email))).toBe(false);
  });

  it('varies students, families, classes, and pickup statuses without broken links', () => {
    expect(catalog.students.filter((student) => student.status === 'INACTIVE').length).toBeGreaterThan(0);
    expect(catalog.students.filter((student) => student.academicLevel === null).length).toBeGreaterThan(0);
    expect(catalog.students.filter((student) => student.classIndexes.length === 0).length).toBeGreaterThan(0);
    expect(catalog.students.filter((student) => student.classIndexes.length === 1).length).toBeGreaterThan(0);
    expect(catalog.students.filter((student) => student.classIndexes.length > 1).length).toBeGreaterThan(0);
    const linked = new Set(catalog.links.map((link) => link.studentIndex));
    expect(catalog.students.filter((student) => !linked.has(student.index)).length).toBeGreaterThan(0);
    const children = new Map<number, number>();
    for (const link of catalog.links) children.set(link.parentIndex, (children.get(link.parentIndex) ?? 0) + 1);
    expect(Math.max(...children.values())).toBeGreaterThan(1);
    const classSizes = catalog.classes.map((course) => catalog.students.filter((student) => student.classIndexes.includes(course.index)).length);
    expect(Math.max(...classSizes) - Math.min(...classSizes)).toBeGreaterThan(5);
    expect(new Set(catalog.pickups.map((pickup) => pickup.status)).size).toBe(9);
    for (const pickup of catalog.pickups) {
      const student = catalog.students[pickup.studentIndex];
      expect(student?.status).toBe('ACTIVE');
      expect(student?.classIndexes).toContain(pickup.classIndex);
      expect(catalog.links.some((link) => link.parentIndex === pickup.parentIndex && link.studentIndex === pickup.studentIndex && link.canRequestPickup)).toBe(true);
    }
    expect(catalog.students.some((student) => student.firstName.length + student.lastName.length > 50)).toBe(true);
    expect(catalog.students.some((student) => /[\u0600-\u06FF]/.test(student.firstName))).toBe(true);
  });

  it('keeps class, teacher, and room schedules from overlapping', () => {
    const teachers = new Map<number, string[]>();
    for (const assignment of catalog.assignments) {
      const list = teachers.get(assignment.classIndex) ?? [];
      list.push(catalog.teachers[assignment.teacherIndex]?.id ?? '');
      teachers.set(assignment.classIndex, list);
    }
    const windows = catalog.schedules.map((schedule) => ({
      id: schedule.id,
      classId: catalog.classes[schedule.classIndex]?.id ?? '',
      weekday: schedule.weekday,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      effectiveFrom: schedule.effectiveFrom,
      effectiveUntil: null,
      teacherIds: teachers.get(schedule.classIndex) ?? [],
    }));
    for (const candidate of windows) expect(scheduleConflict(candidate, windows)).toBeNull();
    const rooms = catalog.schedules.map((schedule) => ({
      id: schedule.id,
      roomId: catalog.rooms[schedule.roomIndex]?.id ?? null,
      weekday: schedule.weekday,
      startTime: schedule.startTime,
      endTime: schedule.endTime,
      effectiveFrom: schedule.effectiveFrom,
      effectiveUntil: null,
    }));
    for (const candidate of rooms) expect(roomScheduleConflict(candidate, rooms)).toBe(false);
    expect(catalog.assignments.filter((row) => row.teacherIndex < 6).length).toBeGreaterThan(6);
  });

  it('produces a session for every schedule inside the seeded window', () => {
    const sessions = sessionsFor(catalog.schedules, now);
    const covered = new Set(sessions.map((session) => session.scheduleKey));
    expect(covered.size).toBe(catalog.schedules.length);
    expect(sessions.every((session) => session.endsAt > session.startsAt)).toBe(true);
  });
});
