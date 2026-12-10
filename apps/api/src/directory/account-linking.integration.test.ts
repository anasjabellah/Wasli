import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
import { queuedInvitationToken } from '../auth/invitation-test-support.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

const ownerUrl = process.env.DATABASE_URL;
if (!ownerUrl) throw new Error('DATABASE_URL is required');
const databaseName = decodeURIComponent(new URL(ownerUrl).pathname.replace(/^\//, '').split('?')[0]);
if (databaseName !== 'wasli_qa') throw new Error('Refusing account-linking tests outside wasli_qa');

const owner = createPrismaClient(ownerUrl);
const nonce = `link-${Date.now()}`;
const password = 'Correct-horse-1';
const otherPassword = 'Different-horse-2';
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

function registration(suffix: string) {
  return {
    centerName: `Link Centre ${suffix}`,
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

async function acceptInvite(setupToken: unknown, secret = password): Promise<void> {
  const accepted = await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: setupToken, password: secret, confirmPassword: secret },
  });
  expect(accepted.status).toBe(200);
}

async function login(email: string, secret = password) {
  const result = await call('/auth/login', { method: 'POST', body: { identifier: email, password: secret } });
  return { status: result.status, token: String(result.body?.accessToken ?? '') };
}

async function membershipsOf(userId: string) {
  return owner.centerMembership.findMany({
    where: { userId },
    select: { centerId: true, role: true, status: true, deletedAt: true },
    orderBy: { role: 'asc' },
  });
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
  await owner.$executeRawUnsafe('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only');
  try {
    if (centerIds.length > 0) {
      await owner.notificationOutbox.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.notification.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.invitationDelivery.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.centerInvitation.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.auditLog.deleteMany({ where: { centerId: { in: centerIds } } });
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
    await owner.$executeRawUnsafe('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only');
    await owner.$disconnect();
  }
});

it('rejects cross-tenant parent and teacher linking and keeps same-center rules', async () => {
  expect((await call('/centers/registrations', { method: 'POST', body: registration('a') })).status).toBe(201);
  expect((await call('/centers/registrations', { method: 'POST', body: registration('b') })).status).toBe(201);
  await owner.center.updateMany({ where: { email: { contains: nonce } }, data: { status: 'ACTIVE' } });
  const adminA = await login(`${nonce}-a@example.com`);
  const adminB = await login(`${nonce}-b@example.com`);
  expect(adminA.status).toBe(200);
  expect(adminB.status).toBe(200);

  const parent = await call('/directory/parents', {
    method: 'POST',
    token: adminA.token,
    body: { firstName: 'Nadia', lastName: 'Bennani', email: `${nonce}-parent@example.com`, password },
  });
  expect(parent.status).toBe(201);
  await acceptInvite(await queuedInvitationToken(owner, `${nonce}-parent@example.com`));
  const parentId = String(parent.body?.id);
  const student = await call('/directory/students', { method: 'POST', token: adminA.token, body: { firstName: 'Lina', lastName: 'Bennani' } });
  expect(student.status).toBe(201);
  const before = await membershipsOf(parentId);
  const stored = await owner.user.findUnique({ where: { id: parentId } });
  const beforeHash = stored?.passwordHash;
  const beforeName = stored?.firstName;

  const [first, second] = await Promise.all([
    call('/directory/teachers', {
      method: 'POST',
      token: adminB.token,
      body: { firstName: 'Taken', lastName: 'Over', email: `${nonce}-parent@example.com`, password: otherPassword },
    }),
    call('/directory/teachers', {
      method: 'POST',
      token: adminB.token,
      body: { firstName: 'Taken', lastName: 'Over', email: `${nonce}-parent@example.com`, password: otherPassword },
    }),
  ]);
  expect([first.status, second.status]).toEqual([409, 409]);
  expect(first.body?.code).toBe('MEMBERSHIP_EXISTS');
  expect(JSON.stringify(first.body)).not.toContain('Link Centre');
  expect(await membershipsOf(parentId)).toEqual(before);
  const unchanged = await owner.user.findUnique({ where: { id: parentId } });
  expect(unchanged?.passwordHash).toBe(beforeHash);
  expect(unchanged?.firstName).toBe(beforeName);
  expect((await login(`${nonce}-parent@example.com`)).status).toBe(200);
  expect((await login(`${nonce}-parent@example.com`, otherPassword)).status).toBe(401);
  expect((await call(`/directory/students/${String(student.body?.id)}`, { token: adminB.token })).status).toBe(404);

  const teacher = await call('/directory/teachers', {
    method: 'POST',
    token: adminA.token,
    body: { firstName: 'Karim', lastName: 'Idrissi', email: `${nonce}-teacher@example.com`, password },
  });
  expect(teacher.status).toBe(201);
  await acceptInvite(await queuedInvitationToken(owner, `${nonce}-teacher@example.com`));
  const teacherId = String(teacher.body?.id);
  const teacherBefore = await membershipsOf(teacherId);
  const asParent = await call('/directory/parents', {
    method: 'POST',
    token: adminB.token,
    body: { firstName: 'Other', lastName: 'Parent', email: `${nonce}-teacher@example.com`, password: otherPassword },
  });
  expect(asParent.status).toBe(409);
  expect(asParent.body?.code).toBe('MEMBERSHIP_EXISTS');
  expect(await membershipsOf(teacherId)).toEqual(teacherBefore);
  expect((await login(`${nonce}-teacher@example.com`)).status).toBe(200);

  const reception = await call('/directory/reception', {
    method: 'POST',
    token: adminB.token,
    body: { firstName: 'Imane', lastName: 'Tazi', email: `${nonce}-parent@example.com`, password: otherPassword },
  });
  expect(reception.status).toBe(409);
  expect(reception.body?.code).toBe('MEMBERSHIP_EXISTS');
  expect(await membershipsOf(parentId)).toEqual(before);

  const sameCenter = await call('/directory/teachers', {
    method: 'POST',
    token: adminA.token,
    body: { firstName: 'Nadia', lastName: 'Bennani', email: `${nonce}-parent@example.com`, password: otherPassword },
  });
  expect(sameCenter.status).toBe(201);
  expect(sameCenter.body?.linkedExisting).toBe(true);
  const sameCenterMemberships = await membershipsOf(parentId);
  expect(sameCenterMemberships.map((membership) => membership.role).sort()).toEqual(['PARENT', 'TEACHER']);
  expect(new Set(sameCenterMemberships.map((membership) => membership.centerId)).size).toBe(1);
  const stillOriginal = await owner.user.findUnique({ where: { id: parentId } });
  expect(stillOriginal?.passwordHash).toBe(beforeHash);
  expect((await login(`${nonce}-parent@example.com`)).status).toBe(200);
  expect((await login(`${nonce}-parent@example.com`, otherPassword)).status).toBe(401);

  const duplicate = await call('/directory/teachers', {
    method: 'POST',
    token: adminA.token,
    body: { firstName: 'Nadia', lastName: 'Bennani', email: `${nonce}-parent@example.com`, password },
  });
  expect(duplicate.status).toBe(409);
  expect(duplicate.body?.code).toBe('MEMBERSHIP_EXISTS');
  expect(await membershipsOf(parentId)).toEqual(sameCenterMemberships);
});
