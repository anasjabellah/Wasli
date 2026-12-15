import type { Prisma } from '../generated/prisma/client.js';

export const studentInclude = {
  classEnrollments: { where: { deletedAt: null }, include: { class: true } },
  parents: { where: { deletedAt: null }, include: { parent: true } },
} satisfies Prisma.StudentInclude;

export const studentDetailInclude = {
  classEnrollments: {
    where: { deletedAt: null },
    include: {
      class: {
        include: {
          teachers: { where: { deletedAt: null }, include: { teacher: true } },
          schedules: { where: { deletedAt: null }, include: { room: { select: { name: true } } } },
        },
      },
    },
  },
  parents: { where: { deletedAt: null }, include: { parent: true } },
  pickupRequests: {
    where: { deletedAt: null },
    orderBy: { requestedAt: 'desc' },
    take: 12,
    include: { requestedBy: true, classSession: { include: { class: true } } },
  },
} satisfies Prisma.StudentInclude;

const weekdayOrder = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

export const scheduleInclude = {
  class: { include: { teachers: { where: { deletedAt: null }, include: { teacher: true } } } },
  room: { select: { name: true } },
} satisfies Prisma.ClassScheduleInclude;

export const classInclude = {
  enrollments: { where: { deletedAt: null }, include: { student: true } },
  teachers: { where: { deletedAt: null }, include: { teacher: true } },
} satisfies Prisma.ClassInclude;

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'P2002';
}

export function isRoomExclusion(error: unknown): boolean {
  const seen = new Set<unknown>();
  const visit = (value: unknown): boolean => {
    if (value == null || seen.has(value)) return false;
    if (typeof value === 'string') return value.includes('class_schedules_room_no_overlap') || value.includes('23P01');
    if (typeof value !== 'object') return false;
    seen.add(value);
    const record = value as { message?: unknown; code?: unknown; meta?: unknown; cause?: unknown };
    if (record.code === '23P01') return true;
    return visit(record.message) || visit(record.meta) || visit(record.cause);
  };
  return visit(error);
}

export function presentRoom(row: {
  id: string;
  name: string;
  description: string | null;
  capacity: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  _count: { schedules: number };
}) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    capacity: row.capacity,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    scheduleCount: row._count.schedules,
  };
}

export function presentSchedule(row: {
  id: string;
  classId: string;
  roomId: string | null;
  weekday: string;
  startTime: string;
  endTime: string;
  effectiveFrom: Date;
  effectiveUntil: Date | null;
  room: { name: string } | null;
  class: { name: string; subject: string | null; teachers: { id: string; teacher: { firstName: string; lastName: string } }[] };
}) {
  return {
    id: row.id,
    classId: row.classId,
    className: row.class.name,
    subject: row.class.subject,
    roomId: row.roomId,
    roomName: row.room?.name ?? null,
    weekday: row.weekday,
    startTime: row.startTime,
    endTime: row.endTime,
    effectiveFrom: row.effectiveFrom.toISOString().slice(0, 10),
    effectiveUntil: row.effectiveUntil ? row.effectiveUntil.toISOString().slice(0, 10) : null,
    teachers: row.class.teachers.map((teacher) => `${teacher.teacher.firstName} ${teacher.teacher.lastName}`),
  };
}

export function presentStudent(student: Prisma.StudentGetPayload<{ include: typeof studentInclude }>) {
  return {
    id: student.id,
    firstName: student.firstName,
    lastName: student.lastName,
    status: student.status,
    dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : null,
    academicLevel: student.academicLevel,
    notes: student.notes,
    classes: student.classEnrollments.filter((enrollment) => !enrollment.class.deletedAt).map((enrollment) => ({
      enrollmentId: enrollment.id,
      id: enrollment.class.id,
      name: enrollment.class.name,
    })),
    parents: student.parents.map((link) => ({
      linkId: link.id,
      id: link.parentUserId,
      name: `${link.parent.firstName} ${link.parent.lastName}`,
      email: link.parent.email,
      phone: link.parent.phone,
      relationship: link.relationship,
      canRequestPickup: link.canRequestPickup,
    })),
  };
}

export function presentStudentDetail(
  student: Prisma.StudentGetPayload<{ include: typeof studentDetailInclude }>,
  broad: boolean,
  memberships: { userId: string; status: string }[],
) {
  const statusByUser = new Map(memberships.map((membership) => [membership.userId, membership.status]));
  return {
    id: student.id,
    firstName: student.firstName,
    lastName: student.lastName,
    status: student.status,
    dateOfBirth: student.dateOfBirth ? student.dateOfBirth.toISOString().slice(0, 10) : null,
    academicLevel: student.academicLevel,
    notes: student.notes,
    createdAt: student.createdAt.toISOString(),
    classes: student.classEnrollments.filter((enrollment) => !enrollment.class.deletedAt).map((enrollment) => ({
      enrollmentId: enrollment.id,
      id: enrollment.class.id,
      name: enrollment.class.name,
      subject: enrollment.class.subject,
      enrolledAt: enrollment.createdAt.toISOString(),
      status: enrollment.class.status,
      room: enrollment.class.room,
      teachers: enrollment.class.teachers.map((assignment) => `${assignment.teacher.firstName} ${assignment.teacher.lastName}`),
      schedules: [...enrollment.class.schedules].sort((left, right) => (
        weekdayOrder.indexOf(left.weekday) - weekdayOrder.indexOf(right.weekday)
        || left.startTime.localeCompare(right.startTime)
        || left.effectiveFrom.toISOString().localeCompare(right.effectiveFrom.toISOString())
        || left.id.localeCompare(right.id)
      )).map((slot) => ({
        id: slot.id,
        weekday: slot.weekday,
        startTime: slot.startTime,
        endTime: slot.endTime,
        roomName: slot.room?.name ?? null,
        effectiveFrom: slot.effectiveFrom.toISOString().slice(0, 10),
        effectiveUntil: slot.effectiveUntil ? slot.effectiveUntil.toISOString().slice(0, 10) : null,
      })),
    })),
    parents: broad ? student.parents.map((link) => ({
      linkId: link.id,
      id: link.parentUserId,
      name: `${link.parent.firstName} ${link.parent.lastName}`,
      email: link.parent.email,
      phone: link.parent.phone,
      relationship: link.relationship,
      canRequestPickup: link.canRequestPickup,
      status: statusByUser.get(link.parentUserId) ?? null,
    })) : [],
    pickups: student.pickupRequests.map((request) => ({
      id: request.id,
      status: request.status,
      requestedAt: request.requestedAt.toISOString(),
      parentName: `${request.requestedBy.firstName} ${request.requestedBy.lastName}`,
      className: request.classSession.class.deletedAt ? null : request.classSession.class.name,
    })),
  };
}

export function presentClass(course: Prisma.ClassGetPayload<{ include: typeof classInclude }>) {
  return {
    id: course.id,
    name: course.name,
    subject: course.subject,
    room: course.room,
    status: course.status,
    students: course.enrollments.filter((enrollment) => !enrollment.student.deletedAt).map((enrollment) => ({
      enrollmentId: enrollment.id,
      studentId: enrollment.studentId,
      name: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
    })),
    teachers: course.teachers.map((assignment) => ({
      assignmentId: assignment.id,
      teacherUserId: assignment.teacherUserId,
      name: `${assignment.teacher.firstName} ${assignment.teacher.lastName}`,
    })),
  };
}
