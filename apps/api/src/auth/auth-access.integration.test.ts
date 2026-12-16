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
const nonce = `auth-access-${Date.now()}`;
const password = 'Correct-horse-1';
const centerName = 'Centre Suspendu';
const userIds: string[] = [];
const centerIds: string[] = [];

let app: INestApplication;
let base = '';
let userId = '';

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
      lastName: 'Suspendue',
      locale: 'fr',
    },
  });
  userId = user.id;
  userIds.push(user.id);
  const center = await owner.center.create({
    data: { name: centerName, slug: nonce, city: 'Casablanca', status: 'SUSPENDED' },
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
    const registered = await owner.user.findUnique({ where: { email: `${nonce}-new@example.com` } });
    expect(registered).toBeNull();
    expect(await owner.user.count({ where: { email: `${nonce}@example.com` } })).toBe(0);
    expect(await owner.center.count({ where: { slug: nonce } })).toBe(0);
  } finally {
    await owner.$executeRawUnsafe('ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_append_only');
    await owner.$disconnect();
  }
});

it('refuses login for an active member of a suspended center without issuing a session', async () => {
  const result = await call('/auth/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-pass' });
  expect(result.status).toBe(403);
  expect(result.body?.code).toBe('CENTER_SUSPENDED');
  expect(result.body?.message).toBe('Ce centre est suspendu.');
  expect(result.body?.centerName).toBe(centerName);
  expect(result.body?.accessToken).toBeUndefined();
  expect(result.body?.refreshToken).toBeUndefined();
  expect(await owner.refreshToken.count({ where: { userId } })).toBe(0);
});

it('logs in by phone when the stored number contains spaces', async () => {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const phoneUser = await owner.user.create({
    data: {
      email: `${nonce}-phone@example.com`,
      phone: '+212 (600) 00-09-99',
      passwordHash,
      firstName: 'Salma',
      lastName: 'Téléphone',
      locale: 'fr',
    },
  });
  userIds.push(phoneUser.id);
  const center = await owner.center.create({
    data: { name: 'Centre Téléphone', slug: `${nonce}-phone`, city: 'Casablanca', status: 'ACTIVE' },
  });
  centerIds.push(center.id);
  await owner.centerMembership.create({
    data: { centerId: center.id, userId: phoneUser.id, role: 'RECEPTION', status: 'ACTIVE' },
  });

  const result = await call('/auth/login', { identifier: '+212600000999', password, turnstileToken: 'test-pass' });
  expect(result.status).toBe(200);
  const mobileOnBrowser = await call('/auth/login', { identifier: '+212600000999', password, turnstileToken: 'test-mobile' });
  expect(mobileOnBrowser.status).toBe(400);
  expect(mobileOnBrowser.body?.code).toBe('CAPTCHA_FAILED');
  const browserOnMobile = await call('/auth/mobile/login', { identifier: '+212600000999', password, turnstileToken: 'test-pass' });
  expect(browserOnMobile.status).toBe(400);
  expect(browserOnMobile.body?.code).toBe('CAPTCHA_FAILED');
  const mobile = await call('/auth/mobile/login', { identifier: '+212600000999', password, turnstileToken: 'test-mobile' });
  expect(mobile.status).toBe(200);
  expect(mobile.body?.accessToken).toEqual(expect.any(String));
  expect(result.body?.accessToken).toEqual(expect.any(String));
  const signedIn = result.body?.user as { id?: string; roles?: string[] } | undefined;
  expect(signedIn?.id).toBe(phoneUser.id);
  expect(signedIn?.roles).toContain('RECEPTION');

  const wrong = await call('/auth/login', { identifier: '+212 600 00 09 99', password: 'not-the-password', turnstileToken: 'test-pass' });
  expect(wrong.status).toBe(401);
  expect(wrong.body?.code).toBe('INVALID_CREDENTIALS');
  expect(wrong.body?.message).toBe('Identifiant ou mot de passe incorrect.');
  expect(wrong.body?.accessToken).toBeUndefined();
});

it('does not open a session when the security check fails', async () => {
  const failed = await call('/auth/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'not-valid' });
  expect(failed.status).toBe(400);
  expect(failed.body?.code).toBe('CAPTCHA_FAILED');
  expect(failed.body?.accessToken).toBeUndefined();
  const outage = await call('/auth/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-outage' });
  expect(outage.status).toBe(503);
  expect(outage.body?.code).toBe('CAPTCHA_UNAVAILABLE');
  const wrongAction = await call('/auth/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-register' });
  expect(wrongAction.status).toBe(400);
  expect(wrongAction.body?.code).toBe('CAPTCHA_FAILED');
  const replayed = await call('/auth/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-replay' });
  expect(replayed.status).toBe(400);
  expect(replayed.body?.code).toBe('CAPTCHA_FAILED');
  const wrongHost = await call('/auth/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-wrong-host' });
  expect(wrongHost.status).toBe(400);
  expect(wrongHost.body?.code).toBe('CAPTCHA_FAILED');
  const stale = await call('/auth/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-stale' });
  expect(stale.status).toBe(400);
  expect(stale.body?.code).toBe('CAPTCHA_FAILED');
  const registerOnMobile = await call('/auth/mobile/login', { identifier: `${nonce}@example.com`, password, turnstileToken: 'test-register' });
  expect(registerOnMobile.status).toBe(400);
  expect(registerOnMobile.body?.code).toBe('CAPTCHA_FAILED');
  expect(registerOnMobile.body?.accessToken).toBeUndefined();
  const missing = await call('/auth/login', { identifier: `${nonce}@example.com`, password });
  expect(missing.status).toBe(400);
  expect(missing.body?.accessToken).toBeUndefined();
  expect(await owner.refreshToken.count({ where: { userId } })).toBe(0);
});

it('rejects public password registration and creates no account', async () => {
  const email = `${nonce}-new@example.com`;
  const result = await call('/auth/register/parent', {
    firstName: 'Salma',
    lastName: 'Bennani',
    email,
    password,
    confirmPassword: password,
  });
  expect(result.status).toBe(403);
  expect(result.body?.code).toBe('REGISTRATION_CLOSED');
  expect(result.body?.message).toBe('Un centre doit vous inviter.');
  expect(await owner.user.findUnique({ where: { email } })).toBeNull();
  expect(await owner.centerMembership.count({ where: { user: { email } } })).toBe(0);
  expect(await owner.refreshToken.count({ where: { user: { email } } })).toBe(0);
});
