import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
import { queuedInvitationToken } from '../auth/invitation-test-support.js';
import { createPrismaClient } from '../prisma/prisma-client.js';
import { addCalendarDays, calendarDate, zonedDateTime, zonedParts } from './session-clock.js';

const ownerUrl = process.env.DATABASE_URL;
if (!ownerUrl) throw new Error('DATABASE_URL is required');
const owner = createPrismaClient(ownerUrl);
const nonce = `sessions-${Date.now()}`;
const password = 'Correct-horse-1';
const zone = 'Africa/Casablanca';
let app: INestApplication;
let base = '';
let token = '';
let parentToken = '';
let classId = '';
let roomId = '';
let studentId = '';
let futureScheduleId = '';
let futureSessionId = '';
let futureDate = '';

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

async function removeCenters(marker: string) {
  const centers = await owner.center.findMany({ where: { email: { contains: marker } }, select: { id: true } });
  const users = await owner.user.findMany({ where: { email: { contains: marker } }, select: { id: true } });
  const centerIds = centers.map((center) => center.id);
  const userIds = users.map((user) => user.id);
  if (centerIds.length === 0 && userIds.length === 0) return;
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
  }
}

beforeAll(async () => {
  await removeCenters('sessions-');
  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  base = `http://127.0.0.1:${address.port}/api/v1`;
  const registered = await call('/centers/registrations', {
    method: 'POST',
    body: {
      centerName: `Centre ${nonce}`,
      centerEmail: `centre-${nonce}@example.com`,
      centerPhone: '+212522000111',
      city: 'Rabat',
      firstName: 'Sara',
      lastName: 'Alami',
      email: `${nonce}-admin@example.com`,
      password,
      confirmPassword: password,
    },
  });
  expect(registered.status).toBe(201);
  expect(registered.body?.status).toBe('PENDING_APPROVAL');
  await owner.center.updateMany({ where: { email: `centre-${nonce}@example.com` }, data: { status: 'ACTIVE' } });
  const login = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-admin@example.com`, password } });
  token = String(login.body?.accessToken);
  const course = await call('/directory/classes', { method: 'POST', token, body: { name: 'Sciences', subject: 'SVT' } });
  classId = String(course.body?.id);
  const room = await call('/directory/rooms', { method: 'POST', token, body: { name: 'Salle 1' } });
  expect(room.status).toBe(201);
  roomId = String(room.body?.id);
  const student = await call('/directory/students', { method: 'POST', token, body: { firstName: 'Lina', lastName: 'Bennani' } });
  studentId = String(student.body?.id);
  await call('/directory/enrollments', { method: 'POST', token, body: { classId, studentId } });
  const parent = await call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Nadia', lastName: 'Bennani', email: `${nonce}-parent@example.com`, password },
  });
  await call('/directory/parent-links', {
    method: 'POST',
    token,
    body: { parentUserId: parent.body?.id, studentId, relationship: 'MOTHER' },
  });
  expect((await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: await queuedInvitationToken(owner, `${nonce}-parent@example.com`), password, confirmPassword: password },
  })).status).toBe(200);
  const parentLogin = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-parent@example.com`, password } });
  parentToken = String(parentLogin.body?.accessToken);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await removeCenters(nonce);
  await owner.$disconnect();
});

it('creates one timezone-correct session and stays idempotent under concurrent generation', async () => {
  const today = zonedParts(new Date(), zone);
  const tomorrow = addCalendarDays(today, 1);
  futureDate = calendarDate(tomorrow);
  const weekday = zonedParts(zonedDateTime(tomorrow.year, tomorrow.month, tomorrow.day, 12, 0, zone), zone).weekday;
  const created = await call('/directory/schedules', {
    method: 'POST',
    token,
    body: { classId, roomId, weekday, startTime: '16:00', endTime: '17:30', effectiveFrom: calendarDate(tomorrow), effectiveUntil: calendarDate(tomorrow) },
  });
  expect(created.status).toBe(201);
  futureScheduleId = String(created.body?.id);
  const expectedStart = zonedDateTime(tomorrow.year, tomorrow.month, tomorrow.day, 16, 0, zone);
  const sessions = await owner.classSession.findMany({ where: { scheduleId: futureScheduleId, deletedAt: null } });
  expect(sessions).toHaveLength(1);
  expect(sessions[0]?.startsAt.toISOString()).toBe(expectedStart.toISOString());
  expect(sessions[0]?.status).toBe('SCHEDULED');
  futureSessionId = sessions[0]?.id ?? '';
  const repeated = await Promise.all([
    call('/directory/sessions/generate', { method: 'POST', token }),
    call('/directory/sessions/generate', { method: 'POST', token }),
  ]);
  expect(repeated.map((result) => result.status)).toEqual([201, 201]);
  expect(await owner.classSession.count({ where: { scheduleId: futureScheduleId, deletedAt: null } })).toBe(1);
});

it('updates a future session when the schedule changes and leaves a started session unchanged', async () => {
  const before = await owner.classSession.findUnique({ where: { id: futureSessionId } });
  const changed = await call(`/directory/schedules/${futureScheduleId}`, {
    method: 'PATCH',
    token,
    body: { classId, roomId, weekday: before ? zonedParts(before.startsAt, zone).weekday : 'MONDAY', startTime: '16:15', endTime: '17:30', effectiveFrom: futureDate, effectiveUntil: futureDate },
  });
  expect(changed.status).toBe(200);
  const updated = await owner.classSession.findUnique({ where: { id: futureSessionId } });
  expect(updated?.startsAt.toISOString()).not.toBe(before?.startsAt.toISOString());
  await owner.classSession.update({ where: { id: futureSessionId }, data: { startsAt: new Date(Date.now() - 60_000), status: 'IN_PROGRESS' } });
  const started = await owner.classSession.findUnique({ where: { id: futureSessionId } });
  await call(`/directory/schedules/${futureScheduleId}`, {
    method: 'PATCH',
    token,
    body: { classId, roomId, weekday: zonedParts(started?.scheduledEndAt ?? new Date(), zone).weekday, startTime: '16:20', endTime: '17:40', effectiveFrom: futureDate, effectiveUntil: futureDate },
  });
  const preserved = await owner.classSession.findUnique({ where: { id: futureSessionId } });
  expect(preserved?.startsAt.toISOString()).toBe(started?.startsAt.toISOString());
});

it('does not recreate a cancelled session and cancels future sessions for an archived class', async () => {
  await owner.classSession.update({
    where: { id: futureSessionId },
    data: { status: 'SCHEDULED', startsAt: new Date(Date.now() + 86_400_000) },
  });
  const cancelled = await call(`/directory/sessions/${futureSessionId}/cancel`, { method: 'POST', token });
  expect(cancelled.status).toBe(201);
  await call('/directory/sessions/generate', { method: 'POST', token });
  expect((await owner.classSession.findUnique({ where: { id: futureSessionId } }))?.status).toBe('CANCELLED');
  expect(await owner.classSession.count({ where: { scheduleId: futureScheduleId, deletedAt: null } })).toBe(1);
  const archived = await call(`/directory/classes/${classId}/archive`, { method: 'POST', token });
  expect(archived.status).toBe(201);
  expect((await owner.classSession.findUnique({ where: { id: futureSessionId } }))?.status).toBe('CANCELLED');
});

it('refuses pickup before a session, allows it during the lead window, and refuses it after closure', async () => {
  const early = await call('/pickup-requests', { method: 'POST', token: parentToken, body: { studentId } });
  expect(early.status).toBe(409);
  expect(early.body?.code).toBe('NO_ACTIVE_SESSION');

  const liveClass = await call('/directory/classes', { method: 'POST', token, body: { name: 'Arabe', subject: 'Arabe' } });
  const liveClassId = String(liveClass.body?.id);
  await call('/directory/enrollments', { method: 'POST', token, body: { classId: liveClassId, studentId } });
  const now = zonedParts(new Date(), zone);
  const startMinute = Math.max(0, now.hour * 60 + now.minute - 40);
  const endMinute = Math.min(23 * 60 + 59, Math.max(now.hour * 60 + now.minute + 10, startMinute + 20));
  const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const slot = await call('/directory/schedules', {
    method: 'POST',
    token,
    body: { classId: liveClassId, roomId, weekday: now.weekday, startTime: clock(startMinute), endTime: clock(endMinute), effectiveFrom: calendarDate(now) },
  });
  expect(slot.status).toBe(201);
  const during = await call('/pickup-requests', { method: 'POST', token: parentToken, body: { studentId } });
  expect(during.status).toBe(201);

  const live = await owner.classSession.findFirst({ where: { scheduleId: String(slot.body?.id), deletedAt: null } });
  await owner.classSession.update({
    where: { id: live?.id },
    data: { scheduledEndAt: new Date(Date.now() - 60_000), status: 'IN_PROGRESS', actualEndAt: null },
  });
  await call('/directory/sessions/generate', { method: 'POST', token });
  const closed = await owner.classSession.findUnique({ where: { id: live?.id } });
  expect(closed?.status).toBe('COMPLETED');
  const late = await call('/pickup-requests', { method: 'POST', token: parentToken, body: { studentId } });
  expect(late.status).toBe(409);
  expect(late.body?.code).toBe('NO_ACTIVE_SESSION');
});
