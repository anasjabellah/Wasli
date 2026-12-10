import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import argon2 from 'argon2';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
// Compiled output is JavaScript only; Vitest loads this module from dist.
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

const ownerUrl = process.env.DATABASE_URL;
if (!ownerUrl) throw new Error('DATABASE_URL is required');

const owner = createPrismaClient(ownerUrl);
const nonce = `reg-${Date.now()}`;
const password = 'Correct-horse-1';
const userIds: string[] = [];
const centerIds: string[] = [];
let app: INestApplication;
let base = '';
let teacherToken = '';
let platformToken = '';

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

function registration(suffix: string, email = `${nonce}-${suffix}@example.com`) {
  return {
    centerName: `Centre ${suffix}`,
    centerEmail: `centre-${nonce}-${suffix}@example.com`,
    centerPhone: '+212522000111',
    city: 'Rabat',
    firstName: 'Sara',
    lastName: 'Alami',
    email,
    password,
    confirmPassword: password,
  };
}

beforeAll(async () => {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const teacher = await owner.user.create({
    data: { email: `${nonce}-teacher@example.com`, passwordHash, firstName: 'Nadia', lastName: 'Teacher' },
  });
  const holder = await owner.center.create({
    data: { name: `Holder ${nonce}`, slug: `holder-${nonce}`, status: 'ACTIVE' },
  });
  userIds.push(teacher.id);
  centerIds.push(holder.id);
  await owner.centerMembership.create({
    data: { centerId: holder.id, userId: teacher.id, role: 'TEACHER', status: 'ACTIVE' },
  });
  const platform = await owner.user.create({
    data: { email: `${nonce}-platform@example.com`, passwordHash, firstName: 'Platform', lastName: 'Admin' },
  });
  userIds.push(platform.id);
  await owner.centerMembership.create({ data: { userId: platform.id, role: 'PLATFORM_ADMIN', status: 'ACTIVE' } });

  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  base = `http://127.0.0.1:${address.port}/api/v1`;
  const teacherLogin = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-teacher@example.com`, password },
  });
  expect(teacherLogin.status).toBe(200);
  teacherToken = String(teacherLogin.body?.accessToken);
  const platformLogin = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-platform@example.com`, password },
  });
  expect(platformLogin.status).toBe(200);
  platformToken = String(platformLogin.body?.accessToken);
}, 60_000);

afterAll(async () => {
  await app?.close();
  const createdUsers = await owner.user.findMany({
    where: { email: { contains: nonce } },
    select: { id: true },
  });
  const createdCenters = await owner.center.findMany({
    where: { OR: [{ email: { contains: nonce } }, { slug: { contains: nonce } }, { id: { in: centerIds } }] },
    select: { id: true },
  });
  const ids = [...new Set([...userIds, ...createdUsers.map((user) => user.id)])];
  const centers = [...new Set([...centerIds, ...createdCenters.map((center) => center.id)])];
  await owner.$executeRawUnsafe('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only');
  try {
    if (centers.length > 0) {
      await owner.auditLog.deleteMany({ where: { centerId: { in: centers } } });
      await owner.centerSettings.deleteMany({ where: { centerId: { in: centers } } });
      await owner.centerMembership.deleteMany({ where: { centerId: { in: centers } } });
      await owner.center.deleteMany({ where: { id: { in: centers } } });
    }
    if (ids.length > 0) {
      await owner.auditLog.deleteMany({ where: { actorUserId: { in: ids } } });
      await owner.refreshToken.deleteMany({ where: { userId: { in: ids } } });
      await owner.centerMembership.deleteMany({ where: { userId: { in: ids } } });
      await owner.user.deleteMany({ where: { id: { in: ids } } });
    }
  } finally {
    await owner.$executeRawUnsafe('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only');
    await owner.$disconnect();
  }
});

it('rejects an incomplete registration without creating a center', async () => {
  const before = await owner.center.count({ where: { email: { contains: nonce } } });
  const result = await call('/centers/registrations', { method: 'POST', body: { centerName: 'A' } });
  expect(result.status).toBe(400);
  expect(result.body?.code).toBe('VALIDATION');
  expect(await owner.center.count({ where: { email: { contains: nonce } } })).toBe(before);
});

it('requires platform approval before a new center administrator can log in', async () => {
  const created = await call('/centers/registrations', { method: 'POST', body: registration('atlas') });
  expect(created.status).toBe(201);
  expect(created.body?.status).toBe('PENDING_APPROVAL');
  const centerId = String(created.body?.centerId);
  expect((await owner.center.findUnique({ where: { id: centerId } }))?.status).toBe('PENDING_APPROVAL');

  const pendingLogin = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-atlas@example.com`, password },
  });
  expect(pendingLogin.status).toBe(403);
  expect(pendingLogin.body?.code).toBe('CENTER_PENDING');
  expect(pendingLogin.body?.accessToken).toBeUndefined();

  const detail = await call(`/platform/centers/${centerId}`, { token: platformToken });
  expect(detail.status).toBe(200);
  expect(detail.body?.status).toBe('PENDING_APPROVAL');

  const duplicate = await call('/centers/registrations', {
    method: 'POST',
    body: registration('other', `${nonce}-atlas@example.com`),
  });
  expect(duplicate.status).toBe(409);
  expect(duplicate.body?.code).toBe('EMAIL_IN_USE');

  expect((await call(`/platform/centers/${centerId}/approve`, { method: 'POST', token: teacherToken, body: {} })).status).toBe(403);
  expect((await call(`/platform/centers/${centerId}/approve`, { method: 'POST', body: {} })).status).toBe(401);

  const approved = await call(`/platform/centers/${centerId}/approve`, { method: 'POST', token: platformToken, body: {} });
  expect(approved.status).toBe(201);
  expect(approved.body?.status).toBe('ACTIVE');
  expect((await owner.center.findUnique({ where: { id: centerId } }))?.status).toBe('ACTIVE');

  const login = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-atlas@example.com`, password },
  });
  expect(login.status).toBe(200);
  const user = login.body?.user;
  const accessToken = login.body?.accessToken;
  if (!user || typeof user !== 'object' || !('roles' in user) || typeof accessToken !== 'string') {
    throw new Error('Expected an active center session');
  }
  expect((user as { roles: string[] }).roles).toContain('CENTER_ADMIN');
  const students = await call('/operations/students', { token: accessToken });
  expect(students.status).toBe(200);

  const rejectedRegistration = await call('/centers/registrations', { method: 'POST', body: registration('refused') });
  expect(rejectedRegistration.status).toBe(201);
  const rejectedId = String(rejectedRegistration.body?.centerId);
  const rejected = await call(`/platform/centers/${rejectedId}/reject`, {
    method: 'POST',
    token: platformToken,
    body: { reason: 'Dossier incomplet' },
  });
  expect(rejected.status).toBe(201);
  expect(rejected.body?.status).toBe('REJECTED');
  const storedRejection = await owner.center.findUnique({ where: { id: rejectedId } });
  expect(storedRejection?.status).toBe('REJECTED');
  expect(storedRejection?.rejectionReason).toBe('Dossier incomplet');
  const rejectedLogin = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-refused@example.com`, password },
  });
  expect(rejectedLogin.status).toBe(403);
  expect(rejectedLogin.body?.code).toBe('CENTER_REJECTED');
  expect(rejectedLogin.body?.accessToken).toBeUndefined();
});

it('keeps an already active center able to log in', async () => {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await owner.user.create({
    data: { email: `${nonce}-existing@example.com`, passwordHash, firstName: 'Existing', lastName: 'Admin' },
  });
  const center = await owner.center.create({
    data: {
      name: `Existing ${nonce}`,
      slug: `existing-${nonce}`,
      email: `centre-${nonce}-existing@example.com`,
      status: 'ACTIVE',
    },
  });
  userIds.push(user.id);
  centerIds.push(center.id);
  await owner.centerMembership.create({
    data: { centerId: center.id, userId: user.id, role: 'CENTER_ADMIN', status: 'ACTIVE' },
  });
  const login = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-existing@example.com`, password },
  });
  expect(login.status).toBe(200);
  expect((login.body?.user as { roles: string[] }).roles).toContain('CENTER_ADMIN');
  const approved = await call(`/platform/centers/${center.id}/approve`, { method: 'POST', token: platformToken, body: {} });
  expect(approved.status).toBe(409);
  expect(approved.body?.code).toBe('CENTER_NOT_PENDING');
  expect((await owner.center.findUnique({ where: { id: center.id } }))?.status).toBe('ACTIVE');
});

it('rolls back a colliding registration so only one account remains', async () => {
  const body = registration('race', `${nonce}-race@example.com`);
  const [first, second] = await Promise.all([
    call('/centers/registrations', { method: 'POST', body }),
    call('/centers/registrations', { method: 'POST', body }),
  ]);
  const statuses = [first.status, second.status].sort();
  expect(statuses).toEqual([201, 409]);
  expect(await owner.user.count({ where: { email: `${nonce}-race@example.com` } })).toBe(1);
  expect(await owner.center.count({ where: { email: `centre-${nonce}-race@example.com` } })).toBe(1);
});
