import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import argon2 from 'argon2';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

function databaseName(value: string | undefined, label: string): void {
  if (!value) throw new Error(`${label} is required`);
  const name = decodeURIComponent(new URL(value).pathname.replace(/^\//, '').split('?')[0] ?? '');
  if (name !== 'wasli_qa') throw new Error(`${label} is not the QA database`);
}

databaseName(process.env.DATABASE_URL, 'DATABASE_URL');
databaseName(process.env.APP_DATABASE_URL, 'APP_DATABASE_URL');

const owner = createPrismaClient(process.env.DATABASE_URL ?? '');
const nonce = `pickup-timing-${Date.now()}`;
const password = 'Correct-horse-1';
const minute = 60_000;
const userIds: string[] = [];
const centerIds: string[] = [];

let app: INestApplication;
let base = '';
let token = '';
let centerId = '';
let parentId = '';
let syncStudentId = '';
let syncClassId = '';
let beforeStudentId = '';
let eligibleStudentId = '';
let zeroStudentId = '';
let beforeEnd = new Date(0);
let eligibleEnd = new Date(0);
let zeroEnd = new Date(0);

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

async function enroll(firstName: string): Promise<{ studentId: string; classId: string }> {
  const course = await owner.class.create({ data: { centerId, name: `${firstName} ${nonce}` } });
  const student = await owner.student.create({ data: { centerId, firstName, lastName: 'Timing' } });
  await owner.classEnrollment.create({ data: { centerId, classId: course.id, studentId: student.id } });
  await owner.parentStudent.create({
    data: { centerId, parentUserId: parentId, studentId: student.id, relationship: 'MOTHER' },
  });
  return { studentId: student.id, classId: course.id };
}

async function openSession(classId: string, endInMs: number): Promise<{ id: string; scheduledEndAt: Date }> {
  const scheduledEndAt = new Date(Date.now() + endInMs);
  const session = await owner.classSession.create({
    data: {
      centerId,
      classId,
      startsAt: new Date(Date.now() - 10 * minute),
      scheduledEndAt,
      status: 'IN_PROGRESS',
    },
  });
  return { id: session.id, scheduledEndAt };
}

async function configure(leadMinutes: number, expiryMinutes = 75): Promise<void> {
  await owner.centerSettings.update({
    where: { centerId },
    data: { pickupLeadMinutes: leadMinutes, requestExpiryMinutes: expiryMinutes },
  });
}

async function createPickup(studentId: string): Promise<{ id: string; before: number; after: number }> {
  const before = Date.now();
  const result = await call('/pickup-requests', { method: 'POST', token, body: { studentId } });
  const after = Date.now();
  expect(result.status).toBe(201);
  const request = result.body?.request as { id?: string } | undefined;
  return { id: String(request?.id), before, after };
}

async function shown(id: string): Promise<{ status: string; notifiedAt: string | null }> {
  const result = await call(`/pickup-requests/${id}`, { token });
  expect(result.status).toBe(200);
  const request = result.body?.request as { status: string; notifiedAt: string | null };
  const stored = await owner.pickupRequest.findUniqueOrThrow({ where: { id } });
  expect(stored.status).toBe(request.status);
  return request;
}

async function seed(input: {
  status: 'PENDING' | 'SCHEDULED' | 'NOTIFIED' | 'PREPARING' | 'READY' | 'HANDED_OVER' | 'CANCELLED' | 'REJECTED' | 'EXPIRED';
  eligibleAt: Date | null;
  expiresAt: Date | null;
}): Promise<string> {
  const session = await openSession(syncClassId, 3 * 60 * minute);
  const row = await owner.pickupRequest.create({
    data: {
      centerId,
      studentId: syncStudentId,
      classSessionId: session.id,
      requestedById: parentId,
      status: input.status,
      eligibleAt: input.eligibleAt,
      expiresAt: input.expiresAt,
      priorityScore: 100,
    },
  });
  return row.id;
}

function waitUntil(time: number): Promise<void> {
  const delay = time - Date.now() + 50;
  return delay > 0 ? new Promise((resolve) => setTimeout(resolve, delay)) : Promise.resolve();
}

beforeAll(async () => {
  const current = await owner.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  if (current[0]?.name !== 'wasli_qa') throw new Error('Refusing pickup timing tests outside wasli_qa');

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const parent = await owner.user.create({
    data: {
      email: `${nonce}@example.com`,
      passwordHash,
      firstName: 'Salma',
      lastName: 'Timing',
      locale: 'fr',
    },
  });
  parentId = parent.id;
  userIds.push(parent.id);
  const center = await owner.center.create({ data: { name: `Centre ${nonce}`, slug: nonce, city: 'Rabat' } });
  centerId = center.id;
  centerIds.push(center.id);
  await owner.centerSettings.create({
    data: { centerId, pickupLeadMinutes: 15, requestExpiryMinutes: 75, pinLength: 6 },
  });
  await owner.centerMembership.create({ data: { centerId, userId: parent.id, role: 'PARENT' } });
  const sync = await enroll('Sync');
  syncStudentId = sync.studentId;
  syncClassId = sync.classId;
  const beforeChild = await enroll('Before');
  const eligibleChild = await enroll('Eligible');
  const zeroChild = await enroll('Zero');
  beforeStudentId = beforeChild.studentId;
  eligibleStudentId = eligibleChild.studentId;
  zeroStudentId = zeroChild.studentId;
  beforeEnd = (await openSession(beforeChild.classId, 90 * minute)).scheduledEndAt;
  eligibleEnd = (await openSession(eligibleChild.classId, 10 * minute)).scheduledEndAt;
  zeroEnd = (await openSession(zeroChild.classId, 50 * minute)).scheduledEndAt;

  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  base = `http://127.0.0.1:${address.port}/api/v1`;
  const login = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-pass' } });
  expect(login.status).toBe(200);
  token = String(login.body?.accessToken);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner.$executeRawUnsafe('ALTER TABLE pickup_events DISABLE TRIGGER pickup_events_append_only');
  await owner.$executeRawUnsafe('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only');
  try {
    if (centerIds.length > 0) {
      await owner.pickupVerification.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.pickupEvent.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.notificationOutbox.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.notification.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.pickupRequest.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.auditLog.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classEnrollment.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.classSession.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.class.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.parentStudent.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.student.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerMembership.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerSettings.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.center.deleteMany({ where: { id: { in: centerIds } } });
    }
    if (userIds.length > 0) {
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

it('creates a pickup before eligibility as SCHEDULED with the exact lead time', async () => {
  await configure(15);
  const created = await createPickup(beforeStudentId);
  const stored = await owner.pickupRequest.findUniqueOrThrow({ where: { id: created.id } });
  expect(stored.status).toBe('SCHEDULED');
  expect(stored.eligibleAt?.getTime()).toBe(beforeEnd.getTime() - 15 * minute);
  expect(stored.notifiedAt).toBeNull();
  expect(stored.expiresAt!.getTime()).toBeGreaterThanOrEqual(created.before + 75 * minute);
  expect(stored.expiresAt!.getTime()).toBeLessThanOrEqual(created.after + 75 * minute);
  expect((await shown(created.id)).status).toBe('SCHEDULED');
});

it('creates a pickup at eligibility as NOTIFIED and stores the exact eligible time', async () => {
  await configure(30);
  const created = await createPickup(eligibleStudentId);
  const stored = await owner.pickupRequest.findUniqueOrThrow({ where: { id: created.id } });
  expect(stored.status).toBe('NOTIFIED');
  expect(stored.eligibleAt?.getTime()).toBe(eligibleEnd.getTime() - 30 * minute);
  expect(stored.eligibleAt!.getTime()).toBeLessThanOrEqual(created.before);
  expect(stored.notifiedAt).not.toBeNull();
  const events = await owner.pickupEvent.findMany({ where: { pickupRequestId: created.id } });
  expect(events.map((event) => `${event.fromStatus ?? ''}:${event.toStatus}`).sort()).toEqual([':PENDING', 'PENDING:NOTIFIED']);
});

it('keeps a zero-minute lead scheduled until the session end and stores that exact instant', async () => {
  await configure(0);
  const created = await createPickup(zeroStudentId);
  const stored = await owner.pickupRequest.findUniqueOrThrow({ where: { id: created.id } });
  expect(stored.status).toBe('SCHEDULED');
  expect(stored.eligibleAt?.getTime()).toBe(zeroEnd.getTime());
  expect(stored.notifiedAt).toBeNull();
  expect((await shown(created.id)).status).toBe('SCHEDULED');
});

it('notifies a pending or scheduled request when eligibility is reached and not before', async () => {
  const future = new Date(Date.now() + 12_000);
  const later = new Date(Date.now() + 60 * minute);
  const pendingFuture = await seed({ status: 'PENDING', eligibleAt: future, expiresAt: later });
  const scheduledFuture = await seed({ status: 'SCHEDULED', eligibleAt: new Date(future.getTime() + 1_000), expiresAt: later });
  expect((await shown(pendingFuture)).status).toBe('PENDING');
  expect((await shown(scheduledFuture)).status).toBe('SCHEDULED');

  const pendingDue = await seed({ status: 'PENDING', eligibleAt: new Date(), expiresAt: later });
  const scheduledDue = await seed({ status: 'SCHEDULED', eligibleAt: new Date(Date.now() - 1), expiresAt: later });
  expect((await shown(pendingDue)).status).toBe('NOTIFIED');
  expect((await shown(scheduledDue)).status).toBe('NOTIFIED');
  expect((await owner.pickupRequest.findUniqueOrThrow({ where: { id: pendingDue } })).notifiedAt).not.toBeNull();

  await waitUntil(future.getTime());
  expect((await shown(pendingFuture)).status).toBe('NOTIFIED');
  await waitUntil(future.getTime() + 1_000);
  expect((await shown(scheduledFuture)).status).toBe('NOTIFIED');
});

it('expires an active request when its expiry is reached and leaves a future expiry unchanged', async () => {
  const future = new Date(Date.now() + 12_000);
  const kept = await seed({ status: 'READY', eligibleAt: new Date(Date.now() - minute), expiresAt: future });
  expect((await shown(kept)).status).toBe('READY');
  const due = await seed({ status: 'NOTIFIED', eligibleAt: new Date(Date.now() - minute), expiresAt: new Date() });
  expect((await shown(due)).status).toBe('EXPIRED');
  await waitUntil(future.getTime());
  expect((await shown(kept)).status).toBe('EXPIRED');
});

it('lets expiry take precedence when eligibility is also due', async () => {
  const reached = new Date(Date.now() - 1_000);
  const id = await seed({ status: 'SCHEDULED', eligibleAt: reached, expiresAt: new Date() });
  expect((await shown(id)).notifiedAt).toBeNull();
  const stored = await owner.pickupRequest.findUniqueOrThrow({ where: { id } });
  expect(stored.status).toBe('EXPIRED');
  expect(stored.notifiedAt).toBeNull();
  const events = await owner.pickupEvent.findMany({ where: { pickupRequestId: id } });
  expect(events.map((event) => event.toStatus)).toEqual(['EXPIRED']);
  expect(events[0]?.fromStatus).toBe('SCHEDULED');
});

it('leaves notified, preparing, and ready requests unchanged before expiry', async () => {
  const past = new Date(Date.now() - minute);
  const future = new Date(Date.now() + 30 * minute);
  const notified = await seed({ status: 'NOTIFIED', eligibleAt: past, expiresAt: future });
  const preparing = await seed({ status: 'PREPARING', eligibleAt: past, expiresAt: future });
  const ready = await seed({ status: 'READY', eligibleAt: past, expiresAt: future });
  expect((await shown(notified)).status).toBe('NOTIFIED');
  expect((await shown(preparing)).status).toBe('PREPARING');
  expect((await shown(ready)).status).toBe('READY');
});

it('leaves terminal requests unchanged when their times are already past', async () => {
  const past = new Date(Date.now() - minute);
  for (const status of ['HANDED_OVER', 'CANCELLED', 'REJECTED', 'EXPIRED'] as const) {
    const id = await seed({ status, eligibleAt: past, expiresAt: past });
    expect((await shown(id)).status).toBe(status);
  }
});
