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
const nonce = `refresh-race-${Date.now()}`;
const password = 'Correct-horse-1';
const userIds: string[] = [];
const centerIds: string[] = [];

let app: INestApplication;
let base = '';
let userId = '';
let originalRefresh = '';
let liveRefresh = '';

async function currentDatabase(url: string, label: string): Promise<void> {
  databaseName(url, label);
  const client = createPrismaClient(url);
  try {
    const rows = await client.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (rows[0]?.name !== 'wasli_qa') throw new Error(`${label} current database is not wasli_qa`);
  } finally {
    await client.$disconnect();
  }
}

async function call(path: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const response = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : null };
}

beforeAll(async () => {
  await currentDatabase(process.env.DATABASE_URL ?? '', 'DATABASE_URL');
  await currentDatabase(process.env.APP_DATABASE_URL ?? '', 'APP_DATABASE_URL');

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await owner.user.create({
    data: {
      email: `${nonce}@example.com`,
      passwordHash,
      firstName: 'Salma',
      lastName: 'Refresh',
      locale: 'fr',
    },
  });
  userId = user.id;
  userIds.push(user.id);
  const center = await owner.center.create({
    data: { name: 'Centre Refresh', slug: nonce, city: 'Casablanca' },
  });
  centerIds.push(center.id);
  await owner.centerMembership.create({
    data: { centerId: center.id, userId: user.id, role: 'PARENT', status: 'ACTIVE' },
  });

  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  base = `http://127.0.0.1:${address.port}/api/v1`;

  const login = await call('/auth/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-pass' });
  expect(login.status).toBe(200);
  originalRefresh = String(login.body?.refreshToken);
  expect(originalRefresh.length).toBeGreaterThanOrEqual(20);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await owner.$executeRawUnsafe('ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_append_only');
  try {
    if (userIds.length > 0) {
      await owner.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
      await owner.auditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await owner.centerMembership.deleteMany({ where: { userId: { in: userIds } } });
      await owner.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (centerIds.length > 0) {
      await owner.auditLog.deleteMany({ where: { centerId: { in: centerIds } } });
      await owner.center.deleteMany({ where: { id: { in: centerIds } } });
    }
    expect(await owner.user.count({ where: { email: `${nonce}@example.com` } })).toBe(0);
    expect(await owner.center.count({ where: { slug: nonce } })).toBe(0);
  } finally {
    await owner.$executeRawUnsafe('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only');
    await owner.$disconnect();
  }
});

it('lets exactly one of two concurrent refreshes claim the same token', async () => {
  const [first, second] = await Promise.all([
    call('/auth/refresh', { refreshToken: originalRefresh }),
    call('/auth/refresh', { refreshToken: originalRefresh }),
  ]);
  const succeeded = [first, second].filter((result) => result.status === 200);
  const failed = [first, second].filter((result) => result.status === 401);
  expect(succeeded).toHaveLength(1);
  expect(failed).toHaveLength(1);
  expect(failed[0]?.body?.code).toBe('SESSION_EXPIRED');
  expect(failed[0]?.body?.message).toBe('Session expirée.');

  liveRefresh = String(succeeded[0]?.body?.refreshToken);
  expect(liveRefresh).not.toBe(originalRefresh);
  expect(typeof succeeded[0]?.body?.accessToken).toBe('string');
  expect(succeeded[0]?.body?.user).toMatchObject({ id: userId, email: `${nonce}@example.com`, roles: ['PARENT'] });

  const rows = await owner.refreshToken.findMany({ where: { userId } });
  expect(rows).toHaveLength(2);
  expect(rows.filter((row) => row.revokedAt === null)).toHaveLength(1);

  const reused = await call('/auth/refresh', { refreshToken: originalRefresh });
  expect(reused.status).toBe(401);
  expect(reused.body?.code).toBe('SESSION_EXPIRED');
  expect(await owner.refreshToken.count({ where: { userId, revokedAt: null } })).toBe(1);
});

it('rotates the winning token once and rejects it after logout', async () => {
  const refreshed = await call('/auth/refresh', { refreshToken: liveRefresh });
  expect(refreshed.status).toBe(200);
  const nextRefresh = String(refreshed.body?.refreshToken);
  expect(nextRefresh).not.toBe(liveRefresh);

  const reused = await call('/auth/refresh', { refreshToken: liveRefresh });
  expect(reused.status).toBe(401);
  expect(reused.body?.code).toBe('SESSION_EXPIRED');

  const logout = await call('/auth/logout', { refreshToken: nextRefresh });
  expect(logout.status).toBe(204);
  const afterLogout = await call('/auth/refresh', { refreshToken: nextRefresh });
  expect(afterLogout.status).toBe(401);
  expect(afterLogout.body?.code).toBe('SESSION_EXPIRED');
  expect(await owner.refreshToken.count({ where: { userId, revokedAt: null } })).toBe(0);
});
