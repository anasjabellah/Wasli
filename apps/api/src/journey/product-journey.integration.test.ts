import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { calendarDate, zonedParts } from '../sessions/session-clock.js';
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
import { queuedInvitationToken } from '../auth/invitation-test-support.js';
import { provisionCenter } from '../centers/provision-center.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

const ownerUrl = process.env.DATABASE_URL;
if (!ownerUrl) throw new Error('DATABASE_URL is required');

const owner = createPrismaClient(ownerUrl);
const nonce = `journey-${Date.now()}`;
const password = 'Correct-horse-1';
let app: INestApplication;
let base = '';

const state: {
  centerId: string;
  otherCenterId: string;
  studentId: string;
  otherStudentId: string;
  classId: string;
  adminToken: string;
  otherAdminToken: string;
  parentToken: string;
  teacherToken: string;
  outsiderToken: string;
  receptionToken: string;
  requestId: string;
  pin: string;
} = {
  centerId: '',
  otherCenterId: '',
  studentId: '',
  otherStudentId: '',
  classId: '',
  adminToken: '',
  otherAdminToken: '',
  parentToken: '',
  teacherToken: '',
  outsiderToken: '',
  receptionToken: '',
  requestId: '',
  pin: '',
};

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

function idOf(result: { body: Record<string, unknown> | null }): string {
  const id = result.body?.id;
  if (typeof id !== 'string') throw new Error('Expected an id');
  return id;
}

function pickupOf(result: { body: Record<string, unknown> | null }): { id: string; status: string; pin: string | null } {
  const request = result.body?.request;
  if (!request || typeof request !== 'object') throw new Error('Expected a pickup');
  return request as { id: string; status: string; pin: string | null };
}

async function acceptInvite(setupToken: unknown): Promise<void> {
  const accepted = await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: setupToken, password, confirmPassword: password },
  });
  expect(accepted.status).toBe(200);
}

async function login(identifier: string): Promise<{ accessToken: string; refreshToken: string; roles: string[] }> {
  const result = await call('/auth/login', { method: 'POST', body: { identifier, password, turnstileToken: 'test-pass' } });
  expect(result.status).toBe(200);
  const user = result.body?.user as { roles: string[] };
  return {
    accessToken: String(result.body?.accessToken),
    refreshToken: String(result.body?.refreshToken),
    roles: user.roles,
  };
}

beforeAll(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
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
      await owner.auditLog.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classSchedule.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.room.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classTeacher.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classSession.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classEnrollment.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.class.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.parentStudent.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.student.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerMembership.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerSettings.deleteMany({ where: { centerId: { in: centerIds } } });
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

it('runs the center setup and pickup handover on PostgreSQL', async () => {
  const created = await provisionCenter(owner, {
    email: `${nonce}-main@example.com`,
    centerEmail: `centre-${nonce}-main@example.com`,
    password,
    name: 'Centre main',
  });
  const other = await provisionCenter(owner, {
    email: `${nonce}-other@example.com`,
    centerEmail: `centre-${nonce}-other@example.com`,
    password,
    name: 'Centre other',
  });
  state.centerId = created.centerId;
  state.otherCenterId = other.centerId;

  const admin = await login(`${nonce}-main@example.com`);
  const otherAdmin = await login(`${nonce}-other@example.com`);
  expect(admin.roles).toContain('CENTER_ADMIN');
  expect(otherAdmin.roles).not.toContain('PARENT');
  state.adminToken = admin.accessToken;
  state.otherAdminToken = otherAdmin.accessToken;

  const empty = await call('/directory/summary', { token: state.otherAdminToken });
  expect(empty.status).toBe(200);
  expect(empty.body).toMatchObject({ students: 0, links: 0, teachers: 0 });
  const emptyOverview = await call('/operations/overview', { token: state.otherAdminToken });
  expect(emptyOverview.status).toBe(200);
  const emptyCounts = emptyOverview.body?.counts as Record<string, number>;
  expect(Object.values(emptyCounts).every((count) => count === 0)).toBe(true);

  const student = await call('/directory/students', {
    method: 'POST',
    token: state.adminToken,
    body: { firstName: 'Amina', lastName: 'Bennani' },
  });
  expect(student.status).toBe(201);
  state.studentId = idOf(student);
  const otherStudent = await call('/directory/students', {
    method: 'POST',
    token: state.adminToken,
    body: { firstName: 'Youssef', lastName: 'Amrani' },
  });
  expect(otherStudent.status).toBe(201);
  state.otherStudentId = idOf(otherStudent);

  const parent = await call('/directory/parents', {
    method: 'POST',
    token: state.adminToken,
    body: { firstName: 'Salma', lastName: 'Bennani', email: `${nonce}-parent@example.com`, password },
  });
  expect(parent.status).toBe(201);
  const storedParent = await owner.user.findUnique({ where: { email: `${nonce}-parent@example.com` } });
  expect(storedParent?.passwordHash.startsWith('$argon2')).toBe(true);
  const teacher = await call('/directory/teachers', {
    method: 'POST',
    token: state.adminToken,
    body: { firstName: 'Nadia', lastName: 'Alaoui', email: `${nonce}-teacher@example.com`, password },
  });
  const outsider = await call('/directory/teachers', {
    method: 'POST',
    token: state.adminToken,
    body: { firstName: 'Karim', lastName: 'Outsider', email: `${nonce}-outsider@example.com`, password },
  });
  expect(teacher.status).toBe(201);
  expect(outsider.status).toBe(201);

  const course = await call('/directory/classes', {
    method: 'POST',
    token: state.adminToken,
    body: { name: 'Maths 4e', subject: 'Mathématiques' },
  });
  expect(course.status).toBe(201);
  state.classId = idOf(course);
  const enrolled = await call('/directory/enrollments', {
    method: 'POST',
    token: state.adminToken,
    body: { classId: state.classId, studentId: state.studentId },
  });
  expect(enrolled.status).toBe(201);
  const linked = await call('/directory/parent-links', {
    method: 'POST',
    token: state.adminToken,
    body: { parentUserId: idOf(parent), studentId: state.studentId, relationship: 'MOTHER' },
  });
  expect(linked.status).toBe(201);
  const assigned = await call('/directory/teacher-classes', {
    method: 'POST',
    token: state.adminToken,
    body: { classId: state.classId, teacherUserId: idOf(teacher) },
  });
  expect(assigned.status).toBe(201);
  const localNow = zonedParts(new Date(), 'Africa/Casablanca');
  const minuteOfDay = localNow.hour * 60 + localNow.minute;
  const startMinute = Math.max(0, minuteOfDay - 40);
  const endMinute = Math.min(23 * 60 + 59, Math.max(minuteOfDay + 10, startMinute + 20));
  const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const room = await call('/directory/rooms', { method: 'POST', token: state.adminToken, body: { name: 'Salle 1' } });
  expect(room.status).toBe(201);
  const slot = await call('/directory/schedules', {
    method: 'POST',
    token: state.adminToken,
    body: {
      classId: state.classId,
      roomId: String(room.body?.id),
      weekday: localNow.weekday,
      startTime: clock(startMinute),
      endTime: clock(endMinute),
      effectiveFrom: calendarDate(localNow),
    },
  });
  expect(slot.status).toBe(201);
  expect(await owner.classSession.count({ where: { centerId: state.centerId, deletedAt: null, status: { in: ['SCHEDULED', 'IN_PROGRESS'] } } })).toBeGreaterThan(0);

  await acceptInvite(await queuedInvitationToken(owner, `${nonce}-parent@example.com`));
  await acceptInvite(await queuedInvitationToken(owner, `${nonce}-teacher@example.com`));
  await acceptInvite(await queuedInvitationToken(owner, `${nonce}-outsider@example.com`));
  const parentSession = await login(`${nonce}-parent@example.com`);
  const teacherSession = await login(`${nonce}-teacher@example.com`);
  const outsiderSession = await login(`${nonce}-outsider@example.com`);
  expect(parentSession.roles).toEqual(['PARENT']);
  expect(teacherSession.roles).toContain('TEACHER');
  state.parentToken = parentSession.accessToken;
  state.teacherToken = teacherSession.accessToken;
  state.outsiderToken = outsiderSession.accessToken;

  const children = await call('/parents/me/children', { token: state.parentToken });
  expect(children.status).toBe(200);
  const childList = children.body?.children as { id: string }[];
  expect(childList.map((child) => child.id)).toEqual([state.studentId]);
  expect((await call(`/parents/me/children/${state.otherStudentId}`, { token: state.parentToken })).status).toBe(404);
  const foreignParent = await call('/directory/parents', {
    method: 'POST',
    token: state.otherAdminToken,
    body: { firstName: 'Omar', lastName: 'Parent', email: `${nonce}-foreign-parent@example.com`, password },
  });
  expect(foreignParent.status).toBe(201);
  await acceptInvite(await queuedInvitationToken(owner, `${nonce}-foreign-parent@example.com`));
  const foreignParentSession = await login(`${nonce}-foreign-parent@example.com`);
  expect((await call(`/parents/me/children/${state.studentId}`, { token: foreignParentSession.accessToken })).status).toBe(404);
  expect((await call(`/parents/me/children/${state.studentId}`, { token: state.otherAdminToken })).status).toBe(403);
  expect((await call(`/directory/students/${state.studentId}`, { token: state.otherAdminToken })).status).toBe(404);

  const reception = await call('/directory/reception', {
    method: 'POST',
    token: state.adminToken,
    body: { firstName: 'Imane', lastName: 'Tazi', email: `${nonce}-reception@example.com`, password },
  });
  expect(reception.status).toBe(201);
  expect(reception.body?.email).toBe(`${nonce}-reception@example.com`);
  expect(JSON.stringify(reception.body)).not.toContain(password);
  await acceptInvite(await queuedInvitationToken(owner, `${nonce}-reception@example.com`));
  expect((await call('/directory/reception', {
    method: 'POST',
    token: state.adminToken,
    body: { firstName: 'Imane', lastName: 'Tazi', email: `${nonce}-reception@example.com`, password },
  })).status).toBe(409);
  expect((await call('/directory/reception', {
    method: 'POST',
    token: state.otherAdminToken,
    body: { firstName: 'Imane', lastName: 'Tazi', email: `${nonce}-reception@example.com`, password },
  })).status).toBe(409);
  const receptionSession = await login(`${nonce}-reception@example.com`);
  expect(receptionSession.roles).toEqual(['RECEPTION']);
  state.receptionToken = receptionSession.accessToken;

  const createdPickup = await call('/pickup-requests', { method: 'POST', token: state.parentToken, body: { studentId: state.studentId } });
  expect(createdPickup.status).toBe(201);
  expect(pickupOf(createdPickup).status).toBe('NOTIFIED');
  expect(pickupOf(createdPickup).pin).toBeNull();
  state.requestId = pickupOf(createdPickup).id;
  const duplicate = await call('/pickup-requests', { method: 'POST', token: state.parentToken, body: { studentId: state.studentId } });
  expect(duplicate.status).toBe(409);
  expect(duplicate.body?.code).toBe('DUPLICATE_PICKUP');

  const teacherQueue = await call('/operations/queue', { token: state.teacherToken });
  expect(teacherQueue.status).toBe(200);
  const teacherRequests = teacherQueue.body?.requests as { id: string; studentName: string }[];
  expect(teacherRequests.some((request) => request.id === state.requestId && request.studentName === 'Amina Bennani')).toBe(true);
  expect(teacherRequests.every((request) => !('pin' in request) || (request as { pin?: string | null }).pin == null)).toBe(true);

  expect((await call(`/pickup-requests/${state.requestId}/prepare`, { method: 'POST', token: state.outsiderToken })).status).toBe(404);
  expect((await call(`/pickup-requests/${state.requestId}/prepare`, { method: 'POST', token: state.otherAdminToken })).status).toBe(404);
  expect((await call(`/pickup-requests/${state.requestId}/prepare`, { method: 'POST', token: state.parentToken })).status).toBe(404);
  expect((await call(`/pickup-requests/${state.requestId}/verify-handover`, { method: 'POST', token: state.parentToken, body: { pin: '000000' } })).status).toBe(404);

  expect((await call(`/pickup-requests/${state.requestId}/prepare`, { method: 'POST', token: state.teacherToken })).status).toBe(201);
  const ready = await call(`/pickup-requests/${state.requestId}/ready`, { method: 'POST', token: state.teacherToken });
  expect(ready.status).toBe(201);
  expect(pickupOf(ready).status).toBe('READY');
  expect(pickupOf(ready).pin).toBeNull();

  const parentView = pickupOf(await call(`/pickup-requests/${state.requestId}`, { token: state.parentToken }));
  expect(parentView.status).toBe('READY');
  expect(parentView.pin).toMatch(/^\d{6}$/);
  state.pin = parentView.pin ?? '';
  const listed = await call('/pickup-requests', { token: state.parentToken });
  expect(JSON.stringify(listed.body)).not.toContain(state.pin);
  const notes = await call('/notifications', { token: state.parentToken });
  expect(JSON.stringify(notes.body)).not.toContain(state.pin);
  const staffQueue = await call('/operations/queue', { token: state.receptionToken });
  expect(JSON.stringify(staffQueue.body)).not.toContain(state.pin);

  const wrong = await call(`/pickup-requests/${state.requestId}/verify-handover`, {
    method: 'POST',
    token: state.receptionToken,
    body: { pin: state.pin === '000000' ? '111111' : '000000' },
  });
  expect(wrong.status).toBe(401);
  expect(wrong.body?.code).toBe('PIN_INVALID');
  const handed = await call(`/pickup-requests/${state.requestId}/verify-handover`, {
    method: 'POST',
    token: state.receptionToken,
    body: { pin: state.pin },
  });
  expect(handed.status).toBe(201);
  expect(pickupOf(handed).status).toBe('HANDED_OVER');
  expect(pickupOf(handed).pin).toBeNull();
  const reused = await call(`/pickup-requests/${state.requestId}/verify-handover`, {
    method: 'POST',
    token: state.receptionToken,
    body: { pin: state.pin },
  });
  expect(reused.status).toBe(409);
  expect(reused.body?.code).toBe('PIN_REUSED');

  const completed = pickupOf(await call(`/pickup-requests/${state.requestId}`, { token: state.parentToken }));
  expect(completed.status).toBe('HANDED_OVER');
  expect(completed.pin).toBeNull();

  const stored = await owner.pickupRequest.count({ where: { centerId: state.centerId, status: 'HANDED_OVER', deletedAt: null } });
  const overview = await call('/operations/overview', { token: state.adminToken });
  expect(overview.status).toBe(200);
  const counts = overview.body?.counts as Record<string, number> | undefined;
  expect(counts?.HANDED_OVER).toBe(stored);
  expect(JSON.stringify(overview.body)).not.toContain(state.pin);
  const history = await call('/operations/queue', { token: state.adminToken });
  const historyRows = history.body?.requests as { id: string; status: string }[];
  expect(historyRows.some((request) => request.id === state.requestId && request.status === 'HANDED_OVER')).toBe(true);
  const events = await owner.pickupEvent.findMany({ where: { pickupRequestId: state.requestId }, orderBy: { createdAt: 'asc' } });
  expect(events.map((event) => event.type)).toEqual(expect.arrayContaining(['CREATED', 'NOTIFIED', 'PREPARING', 'READY', 'HANDED_OVER']));
  const audit = await owner.auditLog.findFirst({ where: { entityId: state.requestId, action: 'pickup.handed_over' } });
  expect(audit?.actorUserId).toBe(idOf(reception));
  const trail = await owner.auditLog.findMany({
    where: { entityId: state.requestId, action: { in: ['pickup.created', 'pickup.ready', 'pickup.handed_over'] } },
  });
  expect(trail.map((row) => row.action)).toEqual(expect.arrayContaining(['pickup.created', 'pickup.ready', 'pickup.handed_over']));
  for (const row of trail) {
    const metadata = row.metadata as { studentId?: string; classSessionId?: string; outcome?: string };
    expect(metadata.studentId).toBe(state.studentId);
    expect(metadata.classSessionId).toEqual(expect.any(String));
    expect(metadata.outcome).toEqual(expect.any(String));
    expect(JSON.stringify(metadata)).not.toContain(state.pin);
  }

  const verification = await owner.pickupVerification.findFirst({ where: { pickupRequestId: state.requestId } });
  expect(verification?.pinHash.startsWith('$argon2')).toBe(true);
  expect(verification?.pinCiphertext).not.toContain(state.pin);
});

it('rejects invalid, expired, exhausted and concurrent handover codes', async () => {
  const next = await call('/pickup-requests', { method: 'POST', token: state.parentToken, body: { studentId: state.studentId } });
  expect(next.status).toBe(201);
  const requestId = pickupOf(next).id;
  expect((await call(`/pickup-requests/${requestId}/prepare`, { method: 'POST', token: state.teacherToken })).status).toBe(201);
  expect((await call(`/pickup-requests/${requestId}/ready`, { method: 'POST', token: state.teacherToken })).status).toBe(201);
  const pin = pickupOf(await call(`/pickup-requests/${requestId}`, { token: state.parentToken })).pin ?? '';
  expect(pin).toMatch(/^\d{6}$/);

  await owner.pickupVerification.updateMany({
    where: { pickupRequestId: requestId },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  const expired = await call(`/pickup-requests/${requestId}/verify-handover`, {
    method: 'POST',
    token: state.receptionToken,
    body: { pin },
  });
  expect(expired.status).toBe(409);
  expect(expired.body?.code).toBe('PIN_EXPIRED');

  await owner.pickupVerification.updateMany({
    where: { pickupRequestId: requestId },
    data: { expiresAt: new Date(Date.now() + 10 * 60_000), attemptCount: 5 },
  });
  const limited = await call(`/pickup-requests/${requestId}/verify-handover`, {
    method: 'POST',
    token: state.receptionToken,
    body: { pin },
  });
  expect(limited.status).toBe(403);

  const fresh = await call('/pickup-requests', { method: 'POST', token: state.parentToken, body: { studentId: state.studentId } });
  expect(fresh.status).toBe(409);
  await owner.pickupRequest.update({ where: { id: requestId }, data: { status: 'CANCELLED' } });
  const replacement = await call('/pickup-requests', { method: 'POST', token: state.parentToken, body: { studentId: state.studentId } });
  expect(replacement.status).toBe(201);
  const replacementId = pickupOf(replacement).id;
  expect((await call(`/pickup-requests/${replacementId}/prepare`, { method: 'POST', token: state.teacherToken })).status).toBe(201);
  expect((await call(`/pickup-requests/${replacementId}/ready`, { method: 'POST', token: state.teacherToken })).status).toBe(201);
  const replacementPin = pickupOf(await call(`/pickup-requests/${replacementId}`, { token: state.parentToken })).pin ?? '';
  const [first, second] = await Promise.all([
    call(`/pickup-requests/${replacementId}/verify-handover`, { method: 'POST', token: state.receptionToken, body: { pin: replacementPin } }),
    call(`/pickup-requests/${replacementId}/verify-handover`, { method: 'POST', token: state.receptionToken, body: { pin: replacementPin } }),
  ]);
  expect([first.status, second.status].sort()).toEqual([201, 409]);
  expect(await owner.pickupRequest.count({ where: { id: replacementId, status: 'HANDED_OVER' } })).toBe(1);
});

it('rejects the wrong role, a revoked refresh token, and an archived child', async () => {
  const invalid = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-parent@example.com`, password: 'wrong-password', turnstileToken: 'test-pass' } });
  expect(invalid.status).toBe(401);
  expect(invalid.body?.code).toBe('INVALID_CREDENTIALS');
  expect(invalid.body?.message).toBe('Identifiant ou mot de passe incorrect.');

  expect((await call('/directory/students', { method: 'POST', token: state.teacherToken, body: { firstName: 'No', lastName: 'Access' } })).status).toBe(403);
  expect((await call('/directory/students', { method: 'POST', token: state.receptionToken, body: { firstName: 'No', lastName: 'Access' } })).status).toBe(403);
  expect((await call('/directory/summary', { token: state.parentToken })).status).toBe(403);
  expect((await call('/operations/overview', { token: state.parentToken })).status).toBe(403);
  expect((await call('/parents/me/children', { token: state.teacherToken })).status).toBe(403);

  const parent = await login(`${nonce}-parent@example.com`);
  const otherSession = await login(`${nonce}-parent@example.com`);
  expect((await call('/parents/me/children', { token: parent.accessToken })).status).toBe(200);
  const loggedOut = await call('/auth/logout', { method: 'POST', body: { refreshToken: parent.refreshToken } });
  expect(loggedOut.status).toBe(204);
  const refreshed = await call('/auth/refresh', { method: 'POST', body: { refreshToken: parent.refreshToken } });
  expect(refreshed.status).toBe(401);
  expect(refreshed.body?.code).toBe('SESSION_EXPIRED');
  const revokedAccess = await call('/parents/me/children', { token: parent.accessToken });
  expect(revokedAccess.status).toBe(401);
  expect(revokedAccess.body?.code).toBe('SESSION_EXPIRED');
  expect((await call('/parents/me/children', { token: otherSession.accessToken })).status).toBe(200);
  const replacement = await login(`${nonce}-parent@example.com`);
  expect((await call('/parents/me/children', { token: replacement.accessToken })).status).toBe(200);

  const archived = await call(`/directory/students/${state.otherStudentId}`, { method: 'DELETE', token: state.adminToken });
  expect(archived.status).toBe(200);
  const summary = await call('/directory/summary', { token: state.adminToken });
  expect(summary.body?.students).toBe(1);
  const hidden = await call(`/parents/me/children/${state.otherStudentId}`, { token: state.parentToken });
  expect(hidden.status).toBe(404);
  const row = await owner.student.findUnique({ where: { id: state.otherStudentId } });
  expect(row?.deletedAt).toBeTruthy();
  expect(row?.status).toBe('INACTIVE');
});
