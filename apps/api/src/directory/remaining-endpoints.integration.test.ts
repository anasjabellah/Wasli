import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
import { queuedInvitationToken } from '../auth/invitation-test-support.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

const ownerUrl = process.env.DATABASE_URL;
const appUrl = process.env.APP_DATABASE_URL;
if (!ownerUrl || !appUrl) throw new Error('DATABASE_URL and APP_DATABASE_URL are required');

function databaseName(value: string): string {
  return decodeURIComponent(new URL(value).pathname.replace(/^\//, '').split('?')[0]);
}

if (databaseName(ownerUrl) !== 'wasli_qa' || databaseName(appUrl) !== 'wasli_qa') {
  throw new Error('Refusing remaining-endpoint tests outside wasli_qa');
}

const owner = createPrismaClient(ownerUrl);
const nonce = `remain-${Date.now()}`;
const password = 'Correct-horse-1';
const missingId = '00000000-0000-4000-8000-000000000001';
let app: INestApplication;
let base = '';
let adminA = '';
let adminB = '';
let teacherToken = '';
let parentToken = '';
let receptionToken = '';
let platformToken = '';
let centerA = '';
let parentId = '';
let teacherId = '';
let classId = '';
let studentId = '';

async function call(path: string, options: { method?: string; token?: string; body?: unknown } = {}) {
  const response = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      accept: 'application/json',
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : null };
}

function registration(suffix: string) {
  return {
    centerName: `Remain ${suffix} ${nonce}`,
    centerEmail: `centre-${nonce}-${suffix}@example.com`,
    centerPhone: '+212522000111',
    city: 'Rabat',
    firstName: 'Sara',
    lastName: 'Alami',
    email: `${nonce}-${suffix}@example.com`,
    password,
    confirmPassword: password,
  };
}

async function login(email: string) {
  const result = await call('/auth/login', { method: 'POST', body: { identifier: email, password } });
  expect(result.status).toBe(200);
  return String(result.body?.accessToken);
}

function nextMonday(): string {
  const date = new Date();
  const delta = (8 - date.getUTCDay()) % 7 || 7;
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

async function createClass(name: string) {
  const created = await call('/directory/classes', { method: 'POST', token: adminA, body: { name, subject: 'Mathématiques' } });
  expect(created.status).toBe(201);
  return String(created.body?.id);
}

async function createStudent(firstName: string) {
  const created = await call('/directory/students', { method: 'POST', token: adminA, body: { firstName, lastName: 'Bennani' } });
  expect(created.status).toBe(201);
  return String(created.body?.id);
}

beforeAll(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  base = `http://127.0.0.1:${address.port}/api/v1`;

  expect((await call('/centers/registrations', { method: 'POST', body: registration('a') })).status).toBe(201);
  const createdB = await call('/centers/registrations', { method: 'POST', body: registration('b') });
  expect(createdB.status).toBe(201);
  await owner.center.updateMany({ where: { email: { contains: nonce } }, data: { status: 'ACTIVE' } });
  centerA = String((await owner.center.findFirst({ where: { email: `centre-${nonce}-a@example.com` } }))?.id);
  adminA = await login(`${nonce}-a@example.com`);
  adminB = await login(`${nonce}-b@example.com`);

  const parent = await call('/directory/parents', {
    method: 'POST',
    token: adminA,
    body: { firstName: 'Nadia', lastName: 'Bennani', email: `${nonce}-parent@example.com`, phone: '+212600000111', password },
  });
  expect(parent.status).toBe(201);
  parentId = String(parent.body?.id);
  const teacher = await call('/directory/teachers', {
    method: 'POST',
    token: adminA,
    body: { firstName: 'Karim', lastName: 'Idrissi', email: `${nonce}-teacher@example.com`, phone: '+212600000222', password },
  });
  expect(teacher.status).toBe(201);
  teacherId = String(teacher.body?.id);
  const reception = await call('/directory/reception', {
    method: 'POST',
    token: adminA,
    body: { firstName: 'Imane', lastName: 'Tazi', email: `${nonce}-reception@example.com`, password },
  });
  expect(reception.status).toBe(201);
  for (const email of [`${nonce}-parent@example.com`, `${nonce}-teacher@example.com`, `${nonce}-reception@example.com`]) {
    const setupToken = await queuedInvitationToken(owner, email);
    expect((await call('/auth/invitations/accept', {
      method: 'POST',
      body: { token: setupToken, password, confirmPassword: password },
    })).status).toBe(200);
  }
  teacherToken = await login(`${nonce}-teacher@example.com`);
  parentToken = await login(`${nonce}-parent@example.com`);
  receptionToken = await login(`${nonce}-reception@example.com`);

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const platform = await owner.user.create({
    data: { email: `${nonce}-platform@example.com`, passwordHash, firstName: 'Platform', lastName: 'Admin', status: 'ACTIVE' },
  });
  await owner.centerMembership.create({ data: { userId: platform.id, role: 'PLATFORM_ADMIN', status: 'ACTIVE' } });
  platformToken = await login(`${nonce}-platform@example.com`);

  classId = await createClass('Maths');
  studentId = await createStudent('Lina');
}, 60_000);

afterAll(async () => {
  await app?.close();
  const centers = await owner.center.findMany({ where: { email: { contains: nonce } }, select: { id: true } });
  const users = await owner.user.findMany({ where: { email: { contains: nonce } }, select: { id: true } });
  const centerIds = centers.map((center) => center.id);
  const userIds = users.map((user) => user.id);
  await owner.$executeRawUnsafe('ALTER TABLE pickup_events DISABLE TRIGGER pickup_events_append_only');
  await owner.$executeRawUnsafe('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only');
  try {
    if (centerIds.length > 0) {
      await owner.pickupVerification.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.pickupEvent.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.notificationOutbox.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.notification.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.invitationDelivery.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerInvitation.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.pickupRequest.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classSession.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classSchedule.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.room.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classTeacher.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classEnrollment.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.parentStudent.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.student.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.class.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.auditLog.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerSettings.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerMembership.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.center.deleteMany({ where: { id: { in: centerIds } } });
    }
    if (userIds.length > 0) {
      await owner.invitationDelivery.deleteMany({ where: { invitation: { userId: { in: userIds } } } });
      await owner.centerInvitation.deleteMany({ where: { userId: { in: userIds } } });
      await owner.notificationOutbox.deleteMany({ where: { notification: { userId: { in: userIds } } } });
      await owner.notification.deleteMany({ where: { userId: { in: userIds } } });
      await owner.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
      await owner.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await owner.centerMembership.deleteMany({ where: { userId: { in: userIds } } });
      await owner.user.deleteMany({ where: { id: { in: userIds } } });
    }
  } finally {
    await owner.$executeRawUnsafe('ALTER TABLE pickup_events ENABLE TRIGGER pickup_events_append_only');
    await owner.$executeRawUnsafe('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only');
    await owner.$disconnect();
  }
});

it('soft-deletes a teacher assignment and rejects unsafe callers', async () => {
  const assignment = await call('/directory/teacher-classes', {
    method: 'POST',
    token: adminA,
    body: { classId, teacherUserId: teacherId },
  });
  expect(assignment.status).toBe(201);
  const assignmentId = String(assignment.body?.id);

  const anonymous = await call(`/directory/teacher-classes/${assignmentId}`, { method: 'DELETE' });
  expect(anonymous.status).toBe(401);
  expect(anonymous.body?.code).toBe('UNAUTHENTICATED');
  for (const token of [teacherToken, parentToken, receptionToken]) {
    const denied = await call(`/directory/teacher-classes/${assignmentId}`, { method: 'DELETE', token });
    expect(denied.status).toBe(403);
    expect(denied.body?.code).toBe('FORBIDDEN');
  }
  const foreign = await call(`/directory/teacher-classes/${assignmentId}`, { method: 'DELETE', token: adminB });
  expect(foreign.status).toBe(404);
  expect(foreign.body?.code).toBe('TEACHER_ASSIGNMENT_NOT_FOUND');
  expect(JSON.stringify(foreign.body)).not.toContain(`Remain a ${nonce}`);
  const invalid = await call('/directory/teacher-classes/not-a-uuid', { method: 'DELETE', token: adminA });
  expect(invalid.status).toBe(400);
  const missing = await call(`/directory/teacher-classes/${missingId}`, { method: 'DELETE', token: adminA });
  expect(missing.status).toBe(404);
  expect(missing.body?.code).toBe('TEACHER_ASSIGNMENT_NOT_FOUND');

  const removed = await call(`/directory/teacher-classes/${assignmentId}`, { method: 'DELETE', token: adminA });
  expect(removed.status).toBe(200);
  expect(removed.body).toMatchObject({ id: assignmentId, removed: true });
  const stored = await owner.classTeacher.findUnique({ where: { id: assignmentId } });
  expect(stored?.deletedAt).toBeInstanceOf(Date);
  expect(await owner.class.count({ where: { id: classId, deletedAt: null } })).toBe(1);
  expect(await owner.user.count({ where: { id: teacherId } })).toBe(1);
  const again = await call(`/directory/teacher-classes/${assignmentId}`, { method: 'DELETE', token: adminA });
  expect(again.status).toBe(404);
  expect(again.body?.code).toBe('TEACHER_ASSIGNMENT_NOT_FOUND');
});

it('soft-deletes an enrollment and leaves the student and class', async () => {
  const enrolled = await call('/directory/enrollments', { method: 'POST', token: adminA, body: { classId, studentId } });
  expect(enrolled.status).toBe(201);
  const enrollmentId = String(enrolled.body?.id);

  expect((await call(`/directory/enrollments/${enrollmentId}`, { method: 'DELETE' })).status).toBe(401);
  expect((await call(`/directory/enrollments/${enrollmentId}`, { method: 'DELETE', token: teacherToken })).body?.code).toBe('FORBIDDEN');
  expect((await call(`/directory/enrollments/${enrollmentId}`, { method: 'DELETE', token: receptionToken })).status).toBe(403);
  const foreign = await call(`/directory/enrollments/${enrollmentId}`, { method: 'DELETE', token: adminB });
  expect(foreign.status).toBe(404);
  expect(foreign.body?.code).toBe('ENROLLMENT_NOT_FOUND');
  expect((await call('/directory/enrollments/not-a-uuid', { method: 'DELETE', token: adminA })).status).toBe(400);
  expect((await call(`/directory/enrollments/${missingId}`, { method: 'DELETE', token: adminA })).body?.code).toBe('ENROLLMENT_NOT_FOUND');

  const removed = await call(`/directory/enrollments/${enrollmentId}`, { method: 'DELETE', token: adminA });
  expect(removed.status).toBe(200);
  expect(removed.body).toMatchObject({ id: enrollmentId, removed: true });
  const stored = await owner.classEnrollment.findUnique({ where: { id: enrollmentId } });
  expect(stored?.deletedAt).toBeInstanceOf(Date);
  expect(await owner.student.count({ where: { id: studentId, deletedAt: null } })).toBe(1);
  expect(await owner.class.count({ where: { id: classId, deletedAt: null } })).toBe(1);
  expect((await call(`/directory/enrollments/${enrollmentId}`, { method: 'DELETE', token: adminA })).status).toBe(404);
});

it('soft-deletes a schedule and cancels its future sessions', async () => {
  const room = await call('/directory/rooms', { method: 'POST', token: adminA, body: { name: 'Salle 1' } });
  expect(room.status).toBe(201);
  const created = await call('/directory/schedules', {
    method: 'POST',
    token: adminA,
    body: { classId, roomId: String(room.body?.id), weekday: 'MONDAY', startTime: '16:00', endTime: '17:30', effectiveFrom: nextMonday() },
  });
  expect(created.status).toBe(201);
  const scheduleId = String(created.body?.id);
  const before = await owner.classSession.findMany({ where: { scheduleId } });
  expect(before.length).toBeGreaterThan(0);
  expect(before.every((session) => session.status === 'SCHEDULED')).toBe(true);

  expect((await call(`/directory/schedules/${scheduleId}`, { method: 'DELETE' })).status).toBe(401);
  expect((await call(`/directory/schedules/${scheduleId}`, { method: 'DELETE', token: parentToken })).status).toBe(403);
  const foreign = await call(`/directory/schedules/${scheduleId}`, { method: 'DELETE', token: adminB });
  expect(foreign.status).toBe(404);
  expect(foreign.body?.code).toBe('SCHEDULE_NOT_FOUND');
  expect(await owner.classSession.count({ where: { scheduleId, status: 'SCHEDULED' } })).toBe(before.length);
  expect((await call('/directory/schedules/not-a-uuid', { method: 'DELETE', token: adminA })).status).toBe(400);
  expect((await call(`/directory/schedules/${missingId}`, { method: 'DELETE', token: adminA })).body?.code).toBe('SCHEDULE_NOT_FOUND');

  const removed = await call(`/directory/schedules/${scheduleId}`, { method: 'DELETE', token: adminA });
  expect(removed.status).toBe(200);
  expect(removed.body?.deleted).toBe(true);
  expect(removed.body?.cancelledSessions).toBe(before.length);
  const stored = await owner.classSchedule.findUnique({ where: { id: scheduleId } });
  expect(stored?.deletedAt).toBeInstanceOf(Date);
  const after = await owner.classSession.findMany({ where: { scheduleId } });
  expect(after).toHaveLength(before.length);
  expect(after.every((session) => session.status === 'CANCELLED')).toBe(true);
  expect((await call(`/directory/schedules/${scheduleId}`, { method: 'DELETE', token: adminA })).status).toBe(404);
});

it('updates a parent profile inside the caller center only', async () => {
  const before = await owner.user.findUnique({ where: { id: parentId } });
  const anonymous = await call(`/directory/parents/${parentId}`, {
    method: 'PATCH',
    body: { firstName: 'Other', lastName: 'Name' },
  });
  expect(anonymous.status).toBe(401);
  expect((await call(`/directory/parents/${parentId}`, {
    method: 'PATCH',
    token: teacherToken,
    body: { firstName: 'Other', lastName: 'Name' },
  })).status).toBe(403);
  const foreign = await call(`/directory/parents/${parentId}`, {
    method: 'PATCH',
    token: adminB,
    body: { firstName: 'Taken', lastName: 'Over', phone: '+212611111111' },
  });
  expect(foreign.status).toBe(404);
  expect(foreign.body?.code).toBe('ACCOUNT_NOT_FOUND');
  expect((await call('/directory/parents/not-a-uuid', {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Nadia', lastName: 'Bennani' },
  })).status).toBe(400);
  expect((await call(`/directory/parents/${missingId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Nadia', lastName: 'Bennani' },
  })).body?.code).toBe('ACCOUNT_NOT_FOUND');
  expect((await call(`/directory/parents/${parentId}`, { method: 'PATCH', token: adminA, body: {} })).body?.code).toBe('VALIDATION');
  const rejectedEmail = await call(`/directory/parents/${parentId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Nadia', lastName: 'Bennani', email: `${nonce}-changed-parent@example.com` },
  });
  expect(rejectedEmail.status).toBe(400);
  expect(rejectedEmail.body?.code).toBe('INVITATION_EMAIL_LOCKED');
  const rejectedPassword = await call(`/directory/parents/${parentId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Nadia', lastName: 'Bennani', password: 'Replacement-horse-9' },
  });
  expect(rejectedPassword.status).toBe(400);
  expect(rejectedPassword.body?.code).toBe('VALIDATION');
  expect((await call(`/directory/parents/${parentId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Nadia', lastName: 'Bennani', phone: '123' },
  })).status).toBe(400);
  expect((await owner.user.findUnique({ where: { id: parentId } }))?.passwordHash).toBe(before?.passwordHash);
  expect((await owner.user.findUnique({ where: { id: parentId } }))?.email).toBe(before?.email);

  const updated = await call(`/directory/parents/${parentId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Najat', lastName: 'Bennani', phone: '+212600000333' },
  });
  expect(updated.status).toBe(200);
  expect(updated.body?.email).toBe(`${nonce}-parent@example.com`);
  const stored = await owner.user.findUnique({ where: { id: parentId } });
  expect(stored?.firstName).toBe('Najat');
  expect(stored?.lastName).toBe('Bennani');
  expect(stored?.phone).toBe('+212600000333');
  expect(stored?.email).toBe(before?.email);
  expect(stored?.passwordHash).toBe(before?.passwordHash);
  const memberships = await owner.centerMembership.findMany({ where: { userId: parentId, deletedAt: null } });
  expect(memberships).toHaveLength(1);
  expect(memberships[0]?.centerId).toBe(centerA);
  expect(memberships[0]?.role).toBe('PARENT');
  expect(memberships[0]?.status).toBe('ACTIVE');
  expect((await login(`${nonce}-parent@example.com`))).toBeTruthy();
});

it('updates a teacher profile and membership status without changing credentials', async () => {
  const before = await owner.user.findUnique({ where: { id: teacherId } });
  expect((await call(`/directory/teachers/${teacherId}`, { method: 'PATCH' })).status).toBe(401);
  expect((await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: receptionToken,
    body: { firstName: 'Karim', lastName: 'Idrissi' },
  })).status).toBe(403);
  const foreign = await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminB,
    body: { firstName: 'Taken', lastName: 'Over' },
  });
  expect(foreign.status).toBe(404);
  expect(foreign.body?.code).toBe('ACCOUNT_NOT_FOUND');
  expect((await call('/directory/teachers/not-a-uuid', {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karim', lastName: 'Idrissi' },
  })).status).toBe(400);
  expect((await call(`/directory/teachers/${missingId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karim', lastName: 'Idrissi' },
  })).status).toBe(404);
  expect((await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: '', lastName: 'Idrissi' },
  })).status).toBe(400);
  const rejectedEmail = await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karim', lastName: 'Idrissi', email: `${nonce}-changed-teacher@example.com` },
  });
  expect(rejectedEmail.status).toBe(400);
  expect(rejectedEmail.body?.code).toBe('INVITATION_EMAIL_LOCKED');
  const rejectedPassword = await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karim', lastName: 'Idrissi', password: 'Replacement-horse-9' },
  });
  expect(rejectedPassword.status).toBe(400);
  expect(rejectedPassword.body?.code).toBe('VALIDATION');

  const inactive = await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karim', lastName: 'El Idrissi', phone: '+212600000444', status: 'INACTIVE' },
  });
  expect(inactive.status).toBe(200);
  expect(inactive.body?.email).toBe(`${nonce}-teacher@example.com`);
  const stored = await owner.user.findUnique({ where: { id: teacherId } });
  expect(stored?.lastName).toBe('El Idrissi');
  expect(stored?.phone).toBe('+212600000444');
  expect(stored?.email).toBe(before?.email);
  expect(stored?.status).toBe('ACTIVE');
  expect(stored?.passwordHash).toBe(before?.passwordHash);
  const inactiveMembership = await owner.centerMembership.findFirst({ where: { userId: teacherId, role: 'TEACHER', centerId: centerA } });
  expect(inactiveMembership?.status).toBe('INACTIVE');

  const preserved = await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karima', lastName: 'El Idrissi', phone: '+212600000555' },
  });
  expect(preserved.status).toBe(200);
  const stillInactive = await owner.centerMembership.findFirst({ where: { userId: teacherId, role: 'TEACHER', centerId: centerA } });
  expect(stillInactive?.status).toBe('INACTIVE');
  expect((await owner.user.findUnique({ where: { id: teacherId } }))?.firstName).toBe('Karima');
  expect((await owner.user.findUnique({ where: { id: teacherId } }))?.passwordHash).toBe(before?.passwordHash);

  const reactivated = await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karima', lastName: 'El Idrissi', phone: '+212600000555', status: 'ACTIVE' },
  });
  expect(reactivated.status).toBe(200);
  expect((await owner.centerMembership.findFirst({ where: { userId: teacherId, role: 'TEACHER', centerId: centerA } }))?.status).toBe('ACTIVE');

  const deactivated = await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karima', lastName: 'El Idrissi', phone: '+212600000555', status: 'INACTIVE' },
  });
  expect(deactivated.status).toBe(200);
  expect((await owner.centerMembership.findFirst({ where: { userId: teacherId, role: 'TEACHER', centerId: centerA } }))?.status).toBe('INACTIVE');
  const restored = await call(`/directory/teachers/${teacherId}`, {
    method: 'PATCH',
    token: adminA,
    body: { firstName: 'Karim', lastName: 'Idrissi', phone: '+212600000222', status: 'ACTIVE' },
  });
  expect(restored.status).toBe(200);
  expect((await owner.centerMembership.findFirst({ where: { userId: teacherId, role: 'TEACHER', centerId: centerA } }))?.status).toBe('ACTIVE');
});

it('returns platform center detail only to a platform administrator', async () => {
  const detail = await call(`/platform/centers/${centerA}`, { token: platformToken });
  expect(detail.status).toBe(200);
  expect(detail.body?.status).toBe('ACTIVE');
  expect(detail.body?.name).toBe(`Remain a ${nonce}`);
  expect(detail.body?.email).toBe(`centre-${nonce}-a@example.com`);
  expect(detail.body?.rejectionReason).toBeNull();
  expect(detail.body?.reviewedAt).toBeNull();
  const administrator = detail.body?.administrator as { email?: string; firstName?: string } | null;
  expect(administrator?.email).toBe(`${nonce}-a@example.com`);
  expect(administrator?.firstName).toBe('Sara');
  const history = detail.body?.history as Array<{ action: string }>;
  expect(history.map((entry) => entry.action)).toContain('center.registered');

  expect((await call(`/platform/centers/${centerA}`)).status).toBe(401);
  for (const token of [adminA, teacherToken, parentToken, receptionToken]) {
    const denied = await call(`/platform/centers/${centerA}`, { token });
    expect(denied.status).toBe(403);
    expect(denied.body?.code).toBe('FORBIDDEN');
    expect(JSON.stringify(denied.body)).not.toContain(`centre-${nonce}-a@example.com`);
  }
  expect((await call('/platform/centers/not-a-uuid', { token: platformToken })).status).toBe(400);
  const missing = await call(`/platform/centers/${missingId}`, { token: platformToken });
  expect(missing.status).toBe(404);
  expect(missing.body?.code).toBe('CENTER_NOT_FOUND');

  const before = await owner.center.findUnique({ where: { id: centerA } });
  const approved = await call(`/platform/centers/${centerA}/approve`, { method: 'POST', token: platformToken, body: {} });
  expect(approved.status).toBe(409);
  expect(approved.body?.code).toBe('CENTER_NOT_PENDING');
  const rejected = await call(`/platform/centers/${centerA}/reject`, {
    method: 'POST',
    token: platformToken,
    body: { reason: 'Dossier incomplet' },
  });
  expect(rejected.status).toBe(409);
  expect(rejected.body?.code).toBe('CENTER_NOT_PENDING');
  const invalidReason = await call(`/platform/centers/${centerA}/reject`, { method: 'POST', token: platformToken, body: { reason: '   ' } });
  expect(invalidReason.status).toBe(400);
  expect(invalidReason.body?.code).toBe('VALIDATION');
  const after = await owner.center.findUnique({ where: { id: centerA } });
  expect(after?.status).toBe('ACTIVE');
  expect(after?.status).toBe(before?.status);
  expect(after?.reviewedAt).toBeNull();
  expect(after?.rejectionReason).toBeNull();
});
