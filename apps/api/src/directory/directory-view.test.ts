import { ACADEMIC_LEVELS } from '@wasli/validation';
import { describe, expect, it } from 'vitest';
import { AcademicLevel } from '../generated/prisma/client.js';
import { isRoomExclusion, isUniqueViolation, presentClass, presentRoom, presentSchedule, presentStudent, presentStudentDetail } from './directory-view.js';

const stamp = new Date('2026-11-10T08:00:00.000Z');

describe('directory view', () => {
  it('keeps the stored academic level identifiers aligned with the database enum', () => {
    expect(Object.values(AcademicLevel)).toEqual([...ACADEMIC_LEVELS]);
  });

  it('recognizes unique violations and room exclusion errors without matching unrelated codes', () => {
    expect(isUniqueViolation({ code: 'P2002' })).toBe(true);
    expect(isUniqueViolation({ code: 'P2003' })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isRoomExclusion({ cause: { meta: { message: 'class_schedules_room_no_overlap' } } })).toBe(true);
    expect(isRoomExclusion({ code: '23P01' })).toBe(true);
    expect(isRoomExclusion({ code: 'P2002' })).toBe(false);
  });

  it('presents a room with ISO timestamps and its schedule count', () => {
    expect(presentRoom({
      id: 'room-1',
      name: 'Salle 1',
      description: null,
      capacity: 20,
      isActive: true,
      createdAt: stamp,
      updatedAt: stamp,
      _count: { schedules: 2 },
    })).toEqual({
      id: 'room-1',
      name: 'Salle 1',
      description: null,
      capacity: 20,
      isActive: true,
      createdAt: '2026-11-10T08:00:00.000Z',
      updatedAt: '2026-11-10T08:00:00.000Z',
      scheduleCount: 2,
    });
  });

  it('presents a schedule with calendar dates and teacher names', () => {
    expect(presentSchedule({
      id: 'slot-1',
      classId: 'class-1',
      roomId: 'room-1',
      weekday: 'MONDAY',
      startTime: '16:00',
      endTime: '17:30',
      effectiveFrom: stamp,
      effectiveUntil: null,
      room: { name: 'Salle 1' },
      class: {
        name: 'Maths',
        subject: 'Math',
        teachers: [{ id: 'assign-1', teacher: { firstName: 'Nadia', lastName: 'Bennani' } }],
      },
    })).toMatchObject({
      className: 'Maths',
      subject: 'Math',
      roomName: 'Salle 1',
      effectiveFrom: '2026-11-10',
      effectiveUntil: null,
      teachers: ['Nadia Bennani'],
    });
  });

  it('hides deleted students and deleted class enrollments from directory responses', () => {
    const course = presentClass({
      id: 'class-1',
      name: 'Maths',
      subject: 'Math',
      room: null,
      status: 'ACTIVE',
      enrollments: [
        { id: 'enroll-1', studentId: 'student-1', student: { deletedAt: null, firstName: 'Adam', lastName: 'Alaoui' } },
        { id: 'enroll-2', studentId: 'student-2', student: { deletedAt: stamp, firstName: 'Gone', lastName: 'Student' } },
      ],
      teachers: [{ id: 'assign-1', teacherUserId: 'teacher-1', teacher: { firstName: 'Nadia', lastName: 'Bennani' } }],
    } as Parameters<typeof presentClass>[0]);
    expect(course.students).toEqual([{ enrollmentId: 'enroll-1', studentId: 'student-1', name: 'Adam Alaoui' }]);
    expect(course.teachers).toEqual([{ assignmentId: 'assign-1', teacherUserId: 'teacher-1', name: 'Nadia Bennani' }]);

    const student = presentStudent({
      id: 'student-1',
      firstName: 'Adam',
      lastName: 'Alaoui',
      status: 'ACTIVE',
      dateOfBirth: stamp,
      academicLevel: 'PRIMARY_4',
      notes: null,
      classEnrollments: [
        { id: 'enroll-1', class: { deletedAt: null, id: 'class-1', name: 'Maths' } },
        { id: 'enroll-2', class: { deletedAt: stamp, id: 'class-2', name: 'Archived' } },
      ],
      parents: [],
    } as unknown as Parameters<typeof presentStudent>[0]);
    expect(student.dateOfBirth).toBe('2026-11-10');
    expect(student.academicLevel).toBe('PRIMARY_4');
    expect(student.classes).toEqual([{ enrollmentId: 'enroll-1', id: 'class-1', name: 'Maths' }]);
  });

  it('sorts detail schedules and hides parent contact unless the reader has a broad role', () => {
    const detail = {
      id: 'student-1',
      firstName: 'Adam',
      lastName: 'Alaoui',
      status: 'ACTIVE',
      dateOfBirth: null,
      academicLevel: null,
      notes: null,
      createdAt: stamp,
      classEnrollments: [{
        id: 'enroll-1',
        createdAt: stamp,
        class: {
          deletedAt: null,
          id: 'class-1',
          name: 'Maths',
          subject: 'Math',
          status: 'ACTIVE',
          room: 'Salle 1',
          teachers: [{ teacher: { firstName: 'Nadia', lastName: 'Bennani' } }],
          schedules: [
            { id: 'b', weekday: 'TUESDAY', startTime: '09:00', endTime: '10:00', effectiveFrom: stamp, effectiveUntil: null, room: null },
            { id: 'a', weekday: 'MONDAY', startTime: '16:00', endTime: '17:00', effectiveFrom: stamp, effectiveUntil: null, room: { name: 'Salle 1' } },
          ],
        },
      }],
      parents: [{
        id: 'link-1',
        parentUserId: 'parent-1',
        relationship: 'MOTHER',
        canRequestPickup: true,
        parent: { firstName: 'Sara', lastName: 'Alaoui', email: 'sara@example.com', phone: null },
      }],
      pickupRequests: [],
    } as unknown as Parameters<typeof presentStudentDetail>[0];

    const narrow = presentStudentDetail(detail, false, []);
    expect(narrow.academicLevel).toBeNull();
    expect(narrow.parents).toEqual([]);
    expect(narrow.classes[0]?.schedules.map((slot) => slot.weekday)).toEqual(['MONDAY', 'TUESDAY']);
    expect(narrow.classes[0]?.room).toBe('Salle 1');

    const broad = presentStudentDetail(detail, true, [{ userId: 'parent-1', status: 'ACTIVE' }]);
    expect(broad.parents[0]).toMatchObject({ name: 'Sara Alaoui', status: 'ACTIVE', email: 'sara@example.com' });
  });
});
