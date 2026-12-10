import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

function databaseName(value: string | undefined, label: string): string {
  if (!value) throw new Error(`${label} is required`);
  const name = decodeURIComponent(new URL(value).pathname.replace(/^\//, '').split('?')[0] ?? '');
  if (name !== 'wasli_qa') throw new Error(`${label} is not the QA database`);
  return name;
}

databaseName(process.env.DATABASE_URL, 'DATABASE_URL');
databaseName(process.env.APP_DATABASE_URL, 'APP_DATABASE_URL');

const owner = createPrismaClient(process.env.DATABASE_URL ?? '');
const nonce = `rooms-${Date.now()}`;
const password = 'Correct-horse-1';
let app: INestApplication;
let base = '';
let token = '';
let otherToken = '';
let classA = '';
let classB = '';
let classC = '';
let otherRoomId = '';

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
    centerName: `Centre ${suffix}`,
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

function slot(classId: string, roomId: string, extra: Record<string, unknown> = {}) {
  return {
    classId,
    roomId,
    weekday: 'MONDAY',
    startTime: '16:00',
    endTime: '17:30',
    effectiveFrom: '2026-11-01',
    effectiveUntil: '2026-11-30',
    ...extra,
  };
}

beforeAll(async () => {
  const current = await owner.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  if (current[0]?.name !== 'wasli_qa') throw new Error('Refusing room tests outside wasli_qa');
  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  base = `http://127.0.0.1:${address.port}/api/v1`;
  expect((await call('/centers/registrations', { method: 'POST', body: registration('one') })).status).toBe(201);
  expect((await call('/centers/registrations', { method: 'POST', body: registration('two') })).status).toBe(201);
  await owner.center.updateMany({ where: { email: { contains: nonce } }, data: { status: 'ACTIVE' } });
  const login = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-one@example.com`, password } });
  const other = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-two@example.com`, password } });
  token = String(login.body?.accessToken);
  otherToken = String(other.body?.accessToken);
  classA = String((await call('/directory/classes', { method: 'POST', token, body: { name: 'Maths' } })).body?.id);
  classB = String((await call('/directory/classes', { method: 'POST', token, body: { name: 'Arabe' } })).body?.id);
  classC = String((await call('/directory/classes', { method: 'POST', token, body: { name: 'Sciences' } })).body?.id);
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
      await owner.class.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.auditLog.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerSettings.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerMembership.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.center.deleteMany({ where: { id: { in: centerIds } } });
    }
    if (userIds.length > 0) {
      await owner.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
      await owner.centerMembership.deleteMany({ where: { userId: { in: userIds } } });
      await owner.user.deleteMany({ where: { id: { in: userIds } } });
    }
  } finally {
    await owner.$executeRawUnsafe('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only');
    await owner.$disconnect();
  }
});

it('manages rooms inside one center and refuses duplicates, foreign access, and deletion after a schedule', async () => {
  const created = await call('/directory/rooms', { method: 'POST', token, body: { name: 'Salle 1', description: 'Rez-de-chaussée', capacity: 18 } });
  expect(created.status).toBe(201);
  expect(created.body).toMatchObject({ name: 'Salle 1', capacity: 18, isActive: true, scheduleCount: 0 });
  const roomId = String(created.body?.id);
  const duplicate = await call('/directory/rooms', { method: 'POST', token, body: { name: 'salle 1' } });
  expect(duplicate.status).toBe(409);
  expect(duplicate.body?.code).toBe('ROOM_NAME_EXISTS');
  const sameNameElsewhere = await call('/directory/rooms', { method: 'POST', token: otherToken, body: { name: 'Salle 1' } });
  expect(sameNameElsewhere.status).toBe(201);
  otherRoomId = String(sameNameElsewhere.body?.id);
  const foreign = await call(`/directory/rooms/${roomId}`, { token: otherToken });
  expect(foreign.status).toBe(404);
  expect(foreign.body?.code).toBe('ROOM_NOT_FOUND');
  const listed = await call('/directory/rooms', { token });
  expect(listed.status).toBe(200);
  const items = listed.body?.items as Array<{ id: string }>;
  expect(items.map((item) => item.id)).toEqual([roomId]);
  const renamed = await call(`/directory/rooms/${roomId}`, {
    method: 'PATCH',
    token,
    body: { name: 'Salle 1', description: 'Étage', capacity: 20, isActive: false },
  });
  expect(renamed.status).toBe(200);
  expect(renamed.body).toMatchObject({ description: 'Étage', capacity: 20, isActive: false });
  const detail = await call(`/directory/rooms/${roomId}`, { token });
  expect(detail.status).toBe(200);
  expect(detail.body).toMatchObject({ isActive: false, scheduleCount: 0 });
  await call(`/directory/rooms/${roomId}`, { method: 'PATCH', token, body: { name: 'Salle 1', description: 'Étage', capacity: 20, isActive: true } });
  const spare = await call('/directory/rooms', { method: 'POST', token, body: { name: 'Salle libre' } });
  expect((await call(`/directory/rooms/${String(spare.body?.id)}`, { method: 'DELETE', token })).status).toBe(200);
  expect((await call(`/directory/rooms/${String(spare.body?.id)}`, { token })).status).toBe(404);
});

it('rejects overlapping room bookings and allows boundaries, other rooms, days, and dates', async () => {
  const rooms = await call('/directory/rooms', { token });
  const roomItems = rooms.body?.items as Array<{ id: string; name: string }>;
  const room1 = roomItems.find((item) => item.name === 'Salle 1')?.id ?? '';
  const otherRoom = await call('/directory/rooms', { method: 'POST', token, body: { name: 'Salle 2' } });
  const room2 = String(otherRoom.body?.id);
  const first = await call('/directory/schedules', { method: 'POST', token, body: slot(classA, room1) });
  expect(first.status).toBe(201);
  const overlap = await call('/directory/schedules', { method: 'POST', token, body: slot(classB, room1, { startTime: '17:00', endTime: '18:00', effectiveFrom: '2026-11-10', effectiveUntil: '2026-11-20' }) });
  expect(overlap.status).toBe(409);
  expect(overlap.body?.code).toBe('ROOM_SCHEDULE_CONFLICT');
  const adjacent = await call('/directory/schedules', { method: 'POST', token, body: slot(classB, room1, { startTime: '17:30', endTime: '18:30', effectiveFrom: '2026-11-10', effectiveUntil: '2026-11-20' }) });
  expect(adjacent.status).toBe(201);
  const other = await call('/directory/schedules', { method: 'POST', token, body: slot(classC, room2, { startTime: '17:00', endTime: '18:00', effectiveFrom: '2026-11-10', effectiveUntil: '2026-11-20' }) });
  expect(other.status).toBe(201);
  const otherDay = await call('/directory/schedules', { method: 'POST', token, body: slot(classB, room1, { weekday: 'TUESDAY' }) });
  expect(otherDay.status).toBe(201);
  const later = await call('/directory/schedules', { method: 'POST', token, body: slot(classB, room1, { effectiveFrom: '2026-12-01', effectiveUntil: '2026-12-15' }) });
  expect(later.status).toBe(201);
  const overlappingDates = await call('/directory/schedules', { method: 'POST', token, body: slot(classB, room1, { startTime: '16:30', endTime: '17:00', effectiveFrom: '2026-11-15', effectiveUntil: '2026-11-16' }) });
  expect(overlappingDates.status).toBe(409);
  expect(overlappingDates.body?.code).toBe('ROOM_SCHEDULE_CONFLICT');
  const kept = await call(`/directory/schedules/${String(adjacent.body?.id)}`, { method: 'PATCH', token, body: slot(classB, room1, { startTime: '17:30', endTime: '18:00', effectiveFrom: '2026-11-10', effectiveUntil: '2026-11-20' }) });
  expect(kept.status).toBe(200);
  const movedIntoConflict = await call(`/directory/schedules/${String(adjacent.body?.id)}`, { method: 'PATCH', token, body: slot(classB, room1, { startTime: '16:30', endTime: '17:30', effectiveFrom: '2026-11-10', effectiveUntil: '2026-11-20' }) });
  expect(movedIntoConflict.status).toBe(409);
  expect(movedIntoConflict.body?.code).toBe('ROOM_SCHEDULE_CONFLICT');
  await call(`/directory/rooms/${room2}`, { method: 'PATCH', token, body: { name: 'Salle 2', description: null, capacity: null, isActive: false } });
  const inactive = await call('/directory/schedules', { method: 'POST', token, body: slot(classA, room2, { weekday: 'WEDNESDAY', startTime: '18:00', endTime: '19:00' }) });
  expect(inactive.status).toBe(409);
  expect(inactive.body?.code).toBe('ROOM_INACTIVE');
  const cross = await call('/directory/schedules', { method: 'POST', token, body: slot(classA, otherRoomId, { weekday: 'FRIDAY' }) });
  expect(cross.status).toBe(404);
  expect(cross.body?.code).toBe('ROOM_NOT_FOUND');
  const open = await call('/directory/schedules', { method: 'POST', token, body: slot(classA, room1, { weekday: 'WEDNESDAY', startTime: '10:00', endTime: '11:00', effectiveFrom: '2026-12-20', effectiveUntil: null }) });
  expect(open.status).toBe(201);
  const beforeOpen = await call('/directory/schedules', { method: 'POST', token, body: slot(classB, room1, { weekday: 'WEDNESDAY', startTime: '10:00', endTime: '11:00', effectiveFrom: '2026-10-01', effectiveUntil: '2026-10-31' }) });
  expect(beforeOpen.status).toBe(201);
  const intoOpen = await call('/directory/schedules', { method: 'POST', token, body: slot(classB, room1, { weekday: 'WEDNESDAY', startTime: '10:00', endTime: '11:00', effectiveFrom: '2027-03-01', effectiveUntil: null }) });
  expect(intoOpen.status).toBe(409);
  expect(intoOpen.body?.code).toBe('ROOM_SCHEDULE_CONFLICT');
  const blocked = await call(`/directory/rooms/${room1}`, { method: 'DELETE', token });
  expect(blocked.status).toBe(409);
  expect(blocked.body?.code).toBe('ROOM_HAS_SCHEDULES');
});

it('lets only one of two concurrent bookings keep the room', async () => {
  const room = await call('/directory/rooms', { method: 'POST', token, body: { name: 'Salle concurrente' } });
  const roomId = String(room.body?.id);
  const body = { weekday: 'SUNDAY', startTime: '08:00', endTime: '09:00', effectiveFrom: '2026-12-01', effectiveUntil: null };
  const [left, right] = await Promise.all([
    call('/directory/schedules', { method: 'POST', token, body: { ...body, classId: classA, roomId } }),
    call('/directory/schedules', { method: 'POST', token, body: { ...body, classId: classB, roomId } }),
  ]);
  const results = [left, right];
  expect(results.filter((result) => result.status === 201)).toHaveLength(1);
  expect(results.filter((result) => result.status === 409 && result.body?.code === 'ROOM_SCHEDULE_CONFLICT')).toHaveLength(1);
  expect(await owner.classSchedule.count({ where: { roomId, deletedAt: null, weekday: 'SUNDAY', startTime: '08:00' } })).toBe(1);
});
