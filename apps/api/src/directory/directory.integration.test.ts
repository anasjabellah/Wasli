import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
import { queuedInvitationToken } from '../auth/invitation-test-support.js';
import { provisionCenter } from '../centers/provision-center.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

const ownerUrl = process.env.DATABASE_URL;
if (!ownerUrl) throw new Error('DATABASE_URL is required');

const owner = createPrismaClient(ownerUrl);
const nonce = `dir-${Date.now()}`;
const password = 'Correct-horse-1';
let app: INestApplication;
let base = '';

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

function classNames(body: Record<string, unknown> | null): string[] {
  if (!Array.isArray(body?.classes)) return [];
  return body.classes.flatMap((item) => {
    if (!item || typeof item !== 'object' || !('name' in item)) return [];
    return [String(item.name)];
  });
}

function recordAt(value: unknown, index: number): Record<string, unknown> | undefined {
  if (!Array.isArray(value)) return undefined;
  const item = value[index];
  return item && typeof item === 'object' ? item as Record<string, unknown> : undefined;
}

beforeAll(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  base = `http://127.0.0.1:${address.port}/api/v1`;
}, 60_000);

afterAll(async () => {
  await app?.close();
  const centers = await owner.center.findMany({ where: { email: { contains: nonce } }, select: { id: true } });
  const users = await owner.user.findMany({ where: { email: { contains: nonce } }, select: { id: true } });
  const centerIds = centers.map((center) => center.id);
  const userIds = users.map((user) => user.id);
  await owner.$executeRawUnsafe('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only');
  try {
    if (centerIds.length > 0) {
      await owner.classSession.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classSchedule.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.room.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classTeacher.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classEnrollment.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.parentStudent.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.student.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.class.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.notificationOutbox.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.notification.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.invitationDelivery.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerInvitation.deleteMany({ where: { centerId: { in: centerIds } } });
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
      await owner.centerMembership.deleteMany({ where: { userId: { in: userIds } } });
      await owner.user.deleteMany({ where: { id: { in: userIds } } });
    }
  } finally {
    await owner.$executeRawUnsafe('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only');
    await owner.$disconnect();
  }
});

it('manages the center directory and rejects other centers and teachers', async () => {
  await provisionCenter(owner, { email: `${nonce}-one@example.com`, centerEmail: `centre-${nonce}-one@example.com`, password, name: 'Centre one' });
  await provisionCenter(owner, { email: `${nonce}-two@example.com`, centerEmail: `centre-${nonce}-two@example.com`, password, name: 'Centre two' });
  const login = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-one@example.com`, password, turnstileToken: 'test-pass' } });
  const otherLogin = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-two@example.com`, password, turnstileToken: 'test-pass' } });
  expect(login.status).toBe(200);
  const token = String(login.body?.accessToken);
  const otherToken = String(otherLogin.body?.accessToken);

  const invalid = await call('/directory/students', { method: 'POST', token, body: { firstName: ' ' } });
  expect(invalid.status).toBe(400);
  expect(invalid.body?.code).toBe('VALIDATION');

  const student = await call('/directory/students', {
    method: 'POST',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani' },
  });
  expect(student.status).toBe(201);
  const studentId = String(student.body?.id);
  const createdDetail = await call(`/directory/students/${studentId}`, { token });
  expect(createdDetail.status).toBe(200);
  expect(createdDetail.body?.classes).toEqual([]);
  expect(student.body?.academicLevel).toBeNull();
  expect(createdDetail.body?.academicLevel).toBeNull();
  const createdLevel = await call('/directory/students', {
    method: 'POST',
    token,
    body: { firstName: 'Yassine', lastName: 'Amrani', academicLevel: 'HIGH_2' },
  });
  expect(createdLevel.status).toBe(201);
  expect(createdLevel.body?.academicLevel).toBe('HIGH_2');
  const createdLevelId = String(createdLevel.body?.id);
  expect((await call(`/directory/students/${createdLevelId}`, { token })).body?.academicLevel).toBe('HIGH_2');
  expect((await call(`/directory/students/${createdLevelId}`, { method: 'DELETE', token })).status).toBe(200);

  const leveled = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', academicLevel: 'PRIMARY_4' },
  });
  expect(leveled.status).toBe(200);
  expect(leveled.body?.academicLevel).toBe('PRIMARY_4');
  const leveledDetail = await call(`/directory/students/${studentId}`, { token });
  expect(leveledDetail.body?.academicLevel).toBe('PRIMARY_4');
  const leveledList = await call('/directory/students?academicLevel=PRIMARY_4', { token });
  expect(leveledList.status).toBe(200);
  const listedItems = Array.isArray(leveledList.body?.items) ? leveledList.body.items : [];
  const listedStudent = listedItems.find((item) => item && typeof item === 'object' && 'id' in item && item.id === studentId);
  expect(listedStudent && typeof listedStudent === 'object' && 'academicLevel' in listedStudent ? listedStudent.academicLevel : null).toBe('PRIMARY_4');
  const otherLevel = await call('/directory/students?academicLevel=PRESCHOOL_PS', { token });
  expect(otherLevel.status).toBe(200);
  const otherItems = Array.isArray(otherLevel.body?.items) ? otherLevel.body.items : [];
  expect(otherItems.some((item) => item && typeof item === 'object' && 'id' in item && item.id === studentId)).toBe(false);
  const unknownLevel = await call('/directory/students?academicLevel=PRIMARY_7', { token });
  expect(unknownLevel.status).toBe(400);
  expect(unknownLevel.body?.code).toBe('VALIDATION');
  const rejectedLevel = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', academicLevel: 'PRIMARY_7' },
  });
  expect(rejectedLevel.status).toBe(400);
  expect(rejectedLevel.body?.code).toBe('VALIDATION');
  expect((await call(`/directory/students/${studentId}`, { token })).body?.academicLevel).toBe('PRIMARY_4');
  const cleared = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', academicLevel: null },
  });
  expect(cleared.status).toBe(200);
  expect(cleared.body?.academicLevel).toBeNull();

  const course = await call('/directory/classes', { method: 'POST', token, body: { name: 'Maths', subject: 'Mathématiques' } });
  expect(course.status).toBe(201);
  const classId = String(course.body?.id);
  const enrolled = await call('/directory/enrollments', { method: 'POST', token, body: { classId, studentId } });
  expect(enrolled.status).toBe(201);
  const enrolledAgain = await call('/directory/enrollments', { method: 'POST', token, body: { classId, studentId } });
  expect(enrolledAgain.status).toBe(409);
  expect(enrolledAgain.body?.code).toBe('ENROLLMENT_EXISTS');
  const renamed = await call(`/directory/classes/${classId}`, { method: 'PATCH', token, body: { name: 'Maths 4e', subject: 'Mathématiques' } });
  expect(renamed.status).toBe(200);
  const edited = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', classId },
  });
  expect(edited.status).toBe(200);

  const arabic = await call('/directory/classes', { method: 'POST', token, body: { name: 'Arabe', subject: 'Langue' } });
  expect(arabic.status).toBe(201);
  const arabicId = String(arabic.body?.id);
  const added = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', classIds: [classId, arabicId] },
  });
  expect(added.status).toBe(200);
  expect(classNames(added.body).sort()).toEqual(['Arabe', 'Maths 4e']);
  const duplicated = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', classIds: [classId, classId, arabicId] },
  });
  expect(duplicated.status).toBe(200);
  expect(await owner.classEnrollment.count({ where: { studentId, deletedAt: null } })).toBe(2);
  const kept = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', classIds: [arabicId] },
  });
  expect(kept.status).toBe(200);
  expect(classNames(kept.body)).toEqual(['Arabe']);
  const grouped = await call('/directory/students', {
    method: 'POST',
    token,
    body: { firstName: 'Youssef', lastName: 'Idrissi', classIds: [classId, arabicId] },
  });
  expect(grouped.status).toBe(201);
  expect(classNames(grouped.body).sort()).toEqual(['Arabe', 'Maths 4e']);
  expect((await call(`/directory/students/${String(grouped.body?.id)}`, { method: 'DELETE', token })).status).toBe(200);
  const outside = await call('/directory/classes', { method: 'POST', token: otherToken, body: { name: 'Hors centre' } });
  expect(outside.status).toBe(201);
  const restored = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', classIds: [classId] },
  });
  expect(classNames(restored.body)).toEqual(['Maths 4e']);
  const rejected = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', classIds: [classId, String(outside.body?.id)] },
  });
  expect(rejected.status).toBe(404);
  expect(rejected.body?.code).toBe('CLASS_NOT_FOUND');
  const unchanged = await call(`/directory/students/${studentId}`, { token });
  expect(classNames(unchanged.body)).toEqual(['Maths 4e']);

  const parent = await call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Salma', lastName: 'Bennani', email: `${nonce}-parent@example.com`, password },
  });
  expect(parent.status).toBe(201);
  expect(parent.body?.status).toBe('invited');
  expect(JSON.stringify(parent.body)).not.toContain('setupToken');
  const storedParent = await owner.user.findUnique({ where: { email: `${nonce}-parent@example.com` } });
  expect(storedParent?.passwordHash.startsWith('$argon2')).toBe(true);
  const parentUserId = String(parent.body?.id);
  expect((await owner.centerMembership.findFirst({ where: { userId: parentUserId, role: 'PARENT', deletedAt: null } }))?.status).toBe('INVITED');
  const parentProfile = await call(`/directory/parents/${parentUserId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Salma', lastName: 'Bennani', phone: '+212611000111' },
  });
  expect(parentProfile.status).toBe(200);
  expect((await owner.user.findUnique({ where: { id: parentUserId } }))?.phone).toBe('+212611000111');
  expect((await owner.user.findUnique({ where: { id: parentUserId } }))?.passwordHash).toBe(storedParent?.passwordHash);
  expect((await owner.centerMembership.findFirst({ where: { userId: parentUserId, role: 'PARENT', deletedAt: null } }))?.status).toBe('INVITED');
  const listed = await call('/directory/parents', { token });
  const listedParent = (listed.body?.items as Array<{ id?: string; status?: string }> | undefined)?.find((item) => item.id === parentUserId);
  expect(listedParent?.status).toBe('INVITED');
  const lockedEmail = await call(`/directory/parents/${parentUserId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Salma', lastName: 'Bennani', email: `${nonce}-other-parent@example.com` },
  });
  expect(lockedEmail.status).toBe(400);
  expect(lockedEmail.body?.code).toBe('INVITATION_EMAIL_LOCKED');
  expect((await owner.user.findUnique({ where: { id: parentUserId } }))?.email).toBe(`${nonce}-parent@example.com`);
  const parentToken = await queuedInvitationToken(owner, `${nonce}-parent@example.com`);
  const acceptedParent = await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: parentToken, password, confirmPassword: password },
  });
  expect(acceptedParent.status).toBe(200);
  expect((await owner.centerMembership.findFirst({ where: { userId: parentUserId, role: 'PARENT', deletedAt: null } }))?.status).toBe('ACTIVE');
  const activeEdit = await call(`/directory/parents/${parentUserId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Salma', lastName: 'Bennani', phone: '+212611000222' },
  });
  expect(activeEdit.status).toBe(200);
  expect((await owner.centerMembership.findFirst({ where: { userId: parentUserId, role: 'PARENT', deletedAt: null } }))?.status).toBe('ACTIVE');
  const reusedParent = await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: parentToken, password, confirmPassword: password },
  });
  expect(reusedParent.status).toBe(400);
  expect(reusedParent.body?.code).toBe('INVALID_INVITATION');
  const link = await call('/directory/parent-links', {
    method: 'POST',
    token,
    body: { parentUserId: String(parent.body?.id), studentId, relationship: 'MOTHER' },
  });
  expect(link.status).toBe(201);
  const widened = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', classIds: [classId, arabicId] },
  });
  expect(widened.status).toBe(200);
  expect(classNames(widened.body).sort()).toEqual(['Arabe', 'Maths 4e']);
  expect(recordAt(widened.body?.parents, 0)?.name).toBe('Salma Bennani');
  const narrowed = await call(`/directory/students/${studentId}`, {
    method: 'PATCH',
    token,
    body: { firstName: 'Amina', lastName: 'Bennani', classIds: [classId] },
  });
  expect(classNames(narrowed.body)).toEqual(['Maths 4e']);
  expect(recordAt(narrowed.body?.parents, 0)?.relationship).toBe('MOTHER');
  const linked = await call(`/directory/students/${studentId}`, { token });
  expect(linked.status).toBe(200);
  expect(linked.body?.firstName).toBe('Amina');
  expect(recordAt(linked.body?.classes, 0)?.name).toBe('Maths 4e');
  expect(recordAt(linked.body?.classes, 0)?.subject).toBe('Mathématiques');
  expect(recordAt(linked.body?.parents, 0)?.name).toBe('Salma Bennani');
  expect(recordAt(linked.body?.parents, 0)?.relationship).toBe('MOTHER');
  expect(typeof linked.body?.createdAt).toBe('string');
  const linkAgain = await call('/directory/parent-links', {
    method: 'POST',
    token,
    body: { parentUserId: String(parent.body?.id), studentId, relationship: 'MOTHER' },
  });
  expect(linkAgain.status).toBe(409);
  expect(linkAgain.body?.code).toBe('LINK_EXISTS');
  const removed = await call(`/directory/parent-links/${String(link.body?.id)}`, { method: 'DELETE', token });
  expect(removed.status).toBe(200);
  expect(await owner.user.count({ where: { email: `${nonce}-parent@example.com` } })).toBe(1);
  expect(await owner.student.count({ where: { id: studentId } })).toBe(1);

  const teacher = await call('/directory/teachers', {
    method: 'POST',
    token,
    body: { firstName: 'Nadia', lastName: 'Alaoui', email: `${nonce}-teacher@example.com`, password },
  });
  expect(teacher.status).toBe(201);
  expect((await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: await queuedInvitationToken(owner, `${nonce}-teacher@example.com`), password, confirmPassword: password },
  })).status).toBe(200);
  const duplicate = await call('/directory/teachers', {
    method: 'POST',
    token,
    body: { firstName: 'Nadia', lastName: 'Alaoui', email: `${nonce}-teacher@example.com`, password },
  });
  expect(duplicate.status).toBe(409);
  const assignment = await call('/directory/teacher-classes', {
    method: 'POST',
    token,
    body: { classId, teacherUserId: String(teacher.body?.id) },
  });
  expect(assignment.status).toBe(201);
  const assignmentAgain = await call('/directory/teacher-classes', {
    method: 'POST',
    token,
    body: { classId, teacherUserId: String(teacher.body?.id) },
  });
  expect(assignmentAgain.status).toBe(409);
  expect(assignmentAgain.body?.code).toBe('ASSIGNMENT_EXISTS');

  const room = await call('/directory/rooms', { method: 'POST', token, body: { name: 'Salle 1' } });
  expect(room.status).toBe(201);
  const roomId = String(room.body?.id);
  const slot = await call('/directory/schedules', {
    method: 'POST',
    token,
    body: { classId, roomId, weekday: 'MONDAY', startTime: '16:00', endTime: '17:30', effectiveFrom: '2026-11-10' },
  });
  expect(slot.status).toBe(201);
  const scheduled = await call(`/directory/students/${studentId}`, { token });
  expect(scheduled.status).toBe(200);
  const scheduledClass = recordAt(scheduled.body?.classes, 0);
  expect(scheduledClass?.teachers).toEqual(['Nadia Alaoui']);
  expect(typeof scheduledClass?.enrolledAt).toBe('string');
  expect(recordAt(scheduledClass?.schedules, 0)?.weekday).toBe('MONDAY');
  expect(recordAt(scheduledClass?.schedules, 0)?.roomName).toBe('Salle 1');
  expect(recordAt(scheduledClass?.schedules, 0)?.effectiveFrom).toBe('2026-11-10');
  expect(recordAt(scheduledClass?.schedules, 0)?.effectiveUntil).toBeNull();
  expect(scheduled.body?.parents).toEqual([]);
  const clash = await call('/directory/schedules', {
    method: 'POST',
    token,
    body: { classId, roomId, weekday: 'MONDAY', startTime: '17:00', endTime: '18:00', effectiveFrom: '2026-11-10' },
  });
  expect(clash.status).toBe(409);
  expect(clash.body?.code).toBe('SCHEDULE_CONFLICT');
  const moved = await call(`/directory/schedules/${String(slot.body?.id)}`, {
    method: 'PATCH',
    token,
    body: { classId, roomId, weekday: 'TUESDAY', startTime: '16:00', endTime: '17:30', effectiveFrom: '2026-11-10' },
  });
  expect(moved.status).toBe(200);

  const teacherLogin = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-teacher@example.com`, password, turnstileToken: 'test-pass' } });
  expect(teacherLogin.status).toBe(200);
  const denied = await call('/directory/students', {
    method: 'POST',
    token: String(teacherLogin.body?.accessToken),
    body: { firstName: 'Youssef', lastName: 'Idrissi' },
  });
  expect(denied.status).toBe(403);

  const foreign = await call(`/directory/students/${studentId}`, { token: otherToken });
  expect(foreign.status).toBe(404);
  const missing = await call('/directory/students/00000000-0000-4000-8000-000000000000', { token });
  expect(missing.status).toBe(404);
  const malformed = await call('/directory/students/not-a-student', { token });
  expect(malformed.status).toBe(400);
  const summary = await call('/directory/summary', { token });
  expect(summary.status).toBe(200);
  expect(summary.body?.students).toBe(1);
  expect(summary.body?.teachers).toBe(1);

  const archived = await call(`/directory/students/${studentId}`, { method: 'DELETE', token });
  expect(archived.status).toBe(200);
  const afterArchive = await call('/directory/summary', { token });
  expect(afterArchive.status).toBe(200);
  expect(afterArchive.body?.students).toBe(0);
  const stillThere = await owner.student.findUnique({ where: { id: studentId } });
  expect(stillThere?.deletedAt).toBeTruthy();
  expect(await owner.pickupRequest.count({ where: { studentId } })).toBe(0);
});

it('binds, revokes and single-uses an invitation inside its center', async () => {
  const admin = await provisionCenter(owner, {
    email: `${nonce}-revoke-admin@example.com`,
    centerEmail: `centre-${nonce}-revoke@example.com`,
    password,
    name: 'Centre revoke',
  });
  await provisionCenter(owner, {
    email: `${nonce}-revoke-other@example.com`,
    centerEmail: `centre-${nonce}-revoke-other@example.com`,
    password,
    name: 'Centre revoke other',
  });
  const adminLogin = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-revoke-admin@example.com`, password, turnstileToken: 'test-pass' } });
  const otherLogin = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-revoke-other@example.com`, password, turnstileToken: 'test-pass' } });
  const token = String(adminLogin.body?.accessToken);
  const otherToken = String(otherLogin.body?.accessToken);
  const email = `${nonce}-revoke-parent@example.com`;
  expect((await call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Nadia', lastName: 'Bennani', email, password },
  })).status).toBe(201);
  const invitation = await owner.centerInvitation.findFirstOrThrow({
    where: { centerId: admin.centerId, usedAt: null, revokedAt: null },
  });
  const setup = await queuedInvitationToken(owner, email);
  expect((await call(`/directory/invitations/${invitation.id}/revoke`, { method: 'POST', token: otherToken })).status).toBe(404);

  const teacherEmail = `${nonce}-revoke-teacher@example.com`;
  expect((await call('/directory/teachers', {
    method: 'POST',
    token,
    body: { firstName: 'Karim', lastName: 'Idrissi', email: teacherEmail, password },
  })).status).toBe(201);
  expect((await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: await queuedInvitationToken(owner, teacherEmail), password, confirmPassword: password },
  })).status).toBe(200);
  const teacherLogin = await call('/auth/login', { method: 'POST', body: { identifier: teacherEmail, password, turnstileToken: 'test-pass' } });
  expect((await call(`/directory/invitations/${invitation.id}/revoke`, {
    method: 'POST',
    token: String(teacherLogin.body?.accessToken),
  })).status).toBe(403);

  const revoked = await call(`/directory/invitations/${invitation.id}/revoke`, { method: 'POST', token });
  expect(revoked.status).toBe(201);
  expect(revoked.body).toEqual({ status: 'revoked' });
  expect((await call('/auth/invitations/preview', { method: 'POST', body: { token: setup } })).body?.code).toBe('INVALID_INVITATION');
  expect((await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: setup, password, confirmPassword: password },
  })).body?.code).toBe('INVALID_INVITATION');
  expect((await owner.centerMembership.findFirst({ where: { userId: invitation.userId, centerId: admin.centerId, role: 'PARENT' } }))?.status).toBe('INACTIVE');

  const raceEmail = `${nonce}-race-parent@example.com`;
  expect((await call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Omar', lastName: 'Bennani', email: raceEmail, password },
  })).status).toBe(201);
  const raceToken = await queuedInvitationToken(owner, raceEmail);
  const [first, second] = await Promise.all([
    call('/auth/invitations/accept', { method: 'POST', body: { token: raceToken, password, confirmPassword: password } }),
    call('/auth/invitations/accept', { method: 'POST', body: { token: raceToken, password, confirmPassword: password } }),
  ]);
  expect([first.status, second.status].sort()).toEqual([200, 400]);
  const raceUser = await owner.user.findUniqueOrThrow({ where: { email: raceEmail } });
  expect(await owner.centerMembership.count({ where: { userId: raceUser.id, centerId: admin.centerId, role: 'PARENT', status: 'ACTIVE' } })).toBe(1);
});
