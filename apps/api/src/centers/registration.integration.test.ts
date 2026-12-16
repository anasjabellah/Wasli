import net from 'node:net';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import argon2 from 'argon2';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
// Compiled output is JavaScript only; Vitest loads this module from dist.
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
// @ts-expect-error dist/centers/centers.service.js has no declaration file.
import { CentersService } from '../../dist/centers/centers.service.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

function databaseName(value: string | undefined, label: string): void {
  if (!value) throw new Error(`${label} is required`);
  const name = decodeURIComponent(new URL(value).pathname.replace(/^\//, '').split('?')[0] ?? '');
  if (name !== 'wasli_qa') throw new Error(`${label} is not the QA database`);
}

databaseName(process.env.DATABASE_URL, 'DATABASE_URL');
databaseName(process.env.APP_DATABASE_URL, 'APP_DATABASE_URL');

const owner = createPrismaClient(process.env.DATABASE_URL ?? '');
const nonce = `reg-${Date.now()}`;
const password = 'Correct-horse-1';
const userIds: string[] = [];
const centerIds: string[] = [];
const previousSmtp = {
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_FROM: process.env.SMTP_FROM,
  SMTP_SECURE: process.env.SMTP_SECURE,
  PASSWORD_RESET_ORIGIN: process.env.PASSWORD_RESET_ORIGIN,
  EMAIL_VERIFICATION_ORIGIN: process.env.EMAIL_VERIFICATION_ORIGIN,
};

type Sink = { port: number; messages: string[]; close: () => Promise<void> };

function startSink(): Promise<Sink> {
  const messages: string[] = [];
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      let buffer = '';
      let collecting = false;
      socket.write('220 sink ready\r\n');
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let progressed = true;
        while (progressed) {
          progressed = false;
          if (collecting) {
            const end = buffer.indexOf('\r\n.\r\n');
            if (end < 0) return;
            messages.push(buffer.slice(0, end));
            buffer = buffer.slice(end + 5);
            collecting = false;
            socket.write('250 queued\r\n');
            progressed = true;
            continue;
          }
          const end = buffer.indexOf('\r\n');
          if (end < 0) return;
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          progressed = true;
          const command = line.toUpperCase();
          if (command === 'DATA') {
            collecting = true;
            socket.write('354 go\r\n');
          } else if (command === 'QUIT') {
            socket.write('221 bye\r\n');
            socket.end();
          } else socket.write('250 ok\r\n');
        }
      });
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('SMTP sink did not bind'));
        return;
      }
      resolve({
        port: address.port,
        messages,
        close: () => new Promise((done) => {
          if (!server.listening) {
            done();
            return;
          }
          server.close(() => done());
        }),
      });
    });
  });
}

let app: INestApplication;
let base = '';
let sink: Sink;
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

async function deliver(): Promise<void> {
  await app.get(CentersService).processDue(new Date());
}

function registration(suffix: string, email = `${nonce}-${suffix}@example.com`, phone = `+2125229${suffix.length}${suffix.charCodeAt(0)}000`) {
  return {
    centerName: `Centre ${suffix}`,
    centerEmail: `centre-${nonce}-${suffix}@example.com`,
    centerPhone: phone,
    city: 'Rabat',
    firstName: 'Sara',
    lastName: 'Alami',
    email,
    password,
    confirmPassword: password,
    acceptTerms: true,
    turnstileToken: 'test-register',
  };
}

function tokenFrom(message: string): string {
  const match = message.match(/\/register\/verify\?token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error('verification link missing');
  return match[1];
}

beforeAll(async () => {
  const current = await owner.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  if (current[0]?.name !== 'wasli_qa') throw new Error('Refusing registration tests outside wasli_qa');
  const appDb = createPrismaClient(process.env.APP_DATABASE_URL ?? '');
  try {
    const rows = await appDb.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
    if (rows[0]?.name !== 'wasli_qa') throw new Error('APP_DATABASE_URL is not wasli_qa');
  } finally {
    await appDb.$disconnect();
  }
  sink = await startSink();
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(sink.port);
  process.env.SMTP_FROM = 'noreply@example.com';
  process.env.SMTP_SECURE = 'plain';
  process.env.PASSWORD_RESET_ORIGIN = 'http://localhost:3000';
  process.env.EMAIL_VERIFICATION_ORIGIN = 'http://127.0.0.1:3000';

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
  const platformLogin = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-platform@example.com`, password, turnstileToken: 'test-pass' },
  });
  expect(platformLogin.status).toBe(200);
  platformToken = String(platformLogin.body?.accessToken);
}, 60_000);

afterAll(async () => {
  await app?.close();
  await sink?.close();
  for (const [key, value] of Object.entries(previousSmtp)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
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
  await owner.centerRegistrationIntent.deleteMany({
    where: { OR: [{ adminEmail: { contains: nonce } }, { centerEmail: { contains: nonce } }] },
  });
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

it('rejects an incomplete registration without creating a center or an intent', async () => {
  const before = await owner.center.count({ where: { email: { contains: nonce } } });
  const result = await call('/centers/registrations', { method: 'POST', body: { centerName: 'A' } });
  expect(result.status).toBe(400);
  expect(result.body?.code).toBe('VALIDATION');
  expect(await owner.center.count({ where: { email: { contains: nonce } } })).toBe(before);
  expect(await owner.centerRegistrationIntent.count({ where: { adminEmail: { contains: nonce } } })).toBe(0);
});

it('rejects a weak password and a missing security check before creating anything', async () => {
  const weak = await call('/centers/registrations', {
    method: 'POST',
    body: { ...registration('weak'), password: 'password1', confirmPassword: 'password1' },
  });
  expect(weak.status).toBe(400);
  expect(weak.body?.code).toBe('VALIDATION');
  const unchecked = await call('/centers/registrations', {
    method: 'POST',
    body: { ...registration('captcha'), turnstileToken: 'test-outage' },
  });
  expect(unchecked.status).toBe(503);
  expect(unchecked.body?.code).toBe('CAPTCHA_UNAVAILABLE');
  const browserToken = await call('/centers/registrations', {
    method: 'POST',
    body: { ...registration('browser'), turnstileToken: 'test-pass' },
  });
  expect(browserToken.status).toBe(400);
  expect(browserToken.body?.code).toBe('CAPTCHA_FAILED');
  const mobileToken = await call('/centers/registrations', {
    method: 'POST',
    body: { ...registration('mobile'), turnstileToken: 'test-mobile' },
  });
  expect(mobileToken.status).toBe(400);
  expect(mobileToken.body?.code).toBe('CAPTCHA_FAILED');
  expect(await owner.centerRegistrationIntent.count({ where: { centerEmail: { contains: `${nonce}-weak` } } })).toBe(0);
  expect(await owner.centerRegistrationIntent.count({ where: { centerEmail: { contains: `${nonce}-captcha` } } })).toBe(0);
  expect(await owner.centerRegistrationIntent.count({ where: { centerEmail: { contains: `${nonce}-browser` } } })).toBe(0);
  expect(await owner.centerRegistrationIntent.count({ where: { centerEmail: { contains: `${nonce}-mobile` } } })).toBe(0);
});

it('keeps the center out of approval until the email link is used', async () => {
  const body = registration('atlas', `${nonce}-atlas@example.com`, '+212522900111');
  const beforeMail = sink.messages.filter((message) => message.includes(body.email)).length;
  const started = Date.now();
  const created = await call('/centers/registrations', { method: 'POST', body });
  const createdMs = Date.now() - started;
  expect(created.status).toBe(200);
  expect(created.body).toEqual({ status: 'accepted' });
  expect(created.body?.centerId).toBeUndefined();
  expect(sink.messages.filter((message) => message.includes(body.email))).toHaveLength(beforeMail);
  expect(createdMs).toBeLessThan(3_000);
  expect(await owner.user.count({ where: { email: body.email } })).toBe(0);
  expect(await owner.center.count({ where: { email: body.centerEmail } })).toBe(0);
  await deliver();
  expect(sink.messages.filter((message) => message.includes(body.email))).toHaveLength(beforeMail + 1);

  const early = await call('/auth/login', {
    method: 'POST',
    body: { identifier: body.email, password, turnstileToken: 'test-pass' },
  });
  expect(early.status).toBe(401);
  expect(early.body?.code).toBe('INVALID_CREDENTIALS');
  expect(early.body?.message).toBe('Identifiant ou mot de passe incorrect.');

  const duplicateStarted = Date.now();
  const duplicateEmail = await call('/centers/registrations', {
    method: 'POST',
    body: registration('copy', body.email, '+212522900222'),
  });
  const duplicateMs = Date.now() - duplicateStarted;
  const duplicatePhone = await call('/centers/registrations', {
    method: 'POST',
    body: registration('phone', `${nonce}-phone@example.com`, '+212522900111'),
  });
  expect(duplicateEmail.body).toEqual({ status: 'accepted' });
  expect(duplicatePhone.body).toEqual(duplicateEmail.body);
  expect(duplicateMs).toBeLessThan(3_000);
  expect(Math.abs(createdMs - duplicateMs)).toBeLessThan(2_000);
  expect(sink.messages.filter((message) => message.includes(body.email))).toHaveLength(beforeMail + 1);
  expect(await owner.centerRegistrationIntent.count({ where: { adminEmail: body.email, usedAt: null } })).toBe(1);
  expect(await owner.user.count({ where: { email: `${nonce}-phone@example.com` } })).toBe(0);

  const verificationMail = sink.messages.at(-1) ?? '';
  expect(verificationMail).toContain('http://127.0.0.1:3000/register/verify?token=');
  expect(verificationMail).not.toContain('http://localhost:3000/register/verify');
  const token = tokenFrom(verificationMail);
  const verified = await call('/centers/registrations/verify', { method: 'POST', body: { token } });
  expect(verified.status).toBe(200);
  expect(verified.body).toEqual({ status: 'PENDING_APPROVAL' });
  const center = await owner.center.findFirstOrThrow({ where: { email: body.centerEmail } });
  expect(center.status).toBe('PENDING_APPROVAL');
  const audit = await owner.auditLog.findFirstOrThrow({ where: { centerId: center.id, action: 'policy.accepted' } });
  expect(audit.metadata).toMatchObject({ policyVersion: '2026-12-15' });
  const registered = await owner.auditLog.findFirstOrThrow({ where: { centerId: center.id, action: 'center.registered' } });
  expect(registered.metadata).toMatchObject({ emailVerified: true });
  expect(await owner.centerRegistrationIntent.findFirst({ where: { adminEmail: body.email } })).toMatchObject({ usedAt: expect.any(Date) });
  expect((await call('/centers/registrations/verify', { method: 'POST', body: { token } })).body?.code).toBe('INVALID_VERIFICATION');

  const pendingLogin = await call('/auth/login', {
    method: 'POST',
    body: { identifier: body.email, password, turnstileToken: 'test-pass' },
  });
  expect(pendingLogin.status).toBe(403);
  expect(pendingLogin.body?.code).toBe('CENTER_PENDING');
  expect(pendingLogin.body?.accessToken).toBeUndefined();

  const teacherLogin = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-teacher@example.com`, password, turnstileToken: 'test-pass' },
  });
  expect((await call(`/platform/centers/${center.id}/approve`, {
    method: 'POST',
    token: String(teacherLogin.body?.accessToken),
    body: {},
  })).status).toBe(403);
  const approved = await call(`/platform/centers/${center.id}/approve`, { method: 'POST', token: platformToken, body: {} });
  expect(approved.status).toBe(201);
  expect(approved.body?.status).toBe('ACTIVE');
  const login = await call('/auth/login', {
    method: 'POST',
    body: { identifier: body.email, password, turnstileToken: 'test-pass' },
  });
  expect(login.status).toBe(200);
  expect((login.body?.user as { roles: string[] }).roles).toContain('CENTER_ADMIN');
});

it('records a rejected center only after the email is verified', async () => {
  const body = registration('refused', `${nonce}-refused@example.com`, '+212522900333');
  expect((await call('/centers/registrations', { method: 'POST', body })).status).toBe(200);
  await deliver();
  const token = tokenFrom(sink.messages.at(-1) ?? '');
  expect((await call('/centers/registrations/verify', { method: 'POST', body: { token } })).status).toBe(200);
  const center = await owner.center.findFirstOrThrow({ where: { email: body.centerEmail } });
  const rejected = await call(`/platform/centers/${center.id}/reject`, {
    method: 'POST',
    token: platformToken,
    body: { reason: 'Dossier incomplet' },
  });
  expect(rejected.status).toBe(201);
  const stored = await owner.center.findUniqueOrThrow({ where: { id: center.id } });
  expect(stored.status).toBe('REJECTED');
  expect(stored.rejectionReason).toBe('Dossier incomplet');
  const rejectedLogin = await call('/auth/login', {
    method: 'POST',
    body: { identifier: body.email, password, turnstileToken: 'test-pass' },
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
    body: { identifier: `${nonce}-existing@example.com`, password, turnstileToken: 'test-pass' },
  });
  expect(login.status).toBe(200);
  expect((login.body?.user as { roles: string[] }).roles).toContain('CENTER_ADMIN');
  const approved = await call(`/platform/centers/${center.id}/approve`, { method: 'POST', token: platformToken, body: {} });
  expect(approved.status).toBe(409);
  expect(approved.body?.code).toBe('CENTER_NOT_PENDING');
});

it('opens only one intent when the same registration arrives twice', async () => {
  const body = registration('race', `${nonce}-race@example.com`, '+212522900444');
  const [first, second] = await Promise.all([
    call('/centers/registrations', { method: 'POST', body }),
    call('/centers/registrations', { method: 'POST', body }),
  ]);
  expect(first.body).toEqual({ status: 'accepted' });
  expect(second.body).toEqual({ status: 'accepted' });
  expect(await owner.centerRegistrationIntent.count({ where: { adminEmail: body.email } })).toBe(1);
  await deliver();
  const token = tokenFrom(sink.messages.filter((message) => message.includes(body.email)).at(-1) ?? '');
  expect((await call('/centers/registrations/verify', { method: 'POST', body: { token } })).status).toBe(200);
  expect(await owner.user.count({ where: { email: body.email } })).toBe(1);
  expect(await owner.center.count({ where: { email: body.centerEmail } })).toBe(1);
});

it('keeps duplicate, unknown, and undeliverable registration attempts indistinguishable', async () => {
  const held = registration('held', `${nonce}-held@example.com`, '+212522900555');
  const created = await call('/centers/registrations', { method: 'POST', body: held });
  expect(created.status).toBe(200);
  expect(created.body).toEqual({ status: 'accepted' });
  const beforeResend = await owner.centerRegistrationIntent.findFirstOrThrow({ where: { adminEmail: held.email, usedAt: null } });
  const known = await call('/centers/registrations/resend', {
    method: 'POST',
    body: { email: held.email, turnstileToken: 'test-register' },
  });
  const unknown = await call('/centers/registrations/resend', {
    method: 'POST',
    body: { email: `${nonce}-nobody@example.com`, turnstileToken: 'test-register' },
  });
  expect(known.status).toBe(unknown.status);
  expect(known.body).toEqual(unknown.body);
  expect(unknown.body).toEqual({ status: 'accepted' });
  const rotated = await owner.centerRegistrationIntent.findFirstOrThrow({ where: { id: beforeResend.id } });
  expect(rotated.tokenHash).not.toBe(beforeResend.tokenHash);

  const sameCenter = registration('same-center', `${nonce}-same-center@example.com`, '+212522900666');
  sameCenter.centerEmail = held.centerEmail;
  const duplicateCenter = await call('/centers/registrations', { method: 'POST', body: sameCenter });
  expect(duplicateCenter.status).toBe(200);
  expect(duplicateCenter.body).toEqual({ status: 'accepted' });
  expect(await owner.user.count({ where: { email: sameCenter.email } })).toBe(0);
  expect(await owner.centerRegistrationIntent.count({ where: { adminEmail: sameCenter.email } })).toBe(0);

  await sink.close();
  const hashBeforeFailure = rotated.tokenHash;
  const beforeFailedMail = sink.messages.length;
  const failedResend = await call('/centers/registrations/resend', {
    method: 'POST',
    body: { email: held.email, turnstileToken: 'test-register' },
  });
  const fresh = registration('undelivered', `${nonce}-undelivered@example.com`, '+212522900777');
  const failedStarted = Date.now();
  const failedCreate = await call('/centers/registrations', { method: 'POST', body: fresh });
  expect(Date.now() - failedStarted).toBeLessThan(3_000);
  expect(failedResend.status).toBe(failedCreate.status);
  expect(failedResend.body).toEqual(failedCreate.body);
  expect(failedCreate.body).toEqual({ status: 'accepted' });
  expect(sink.messages.length).toBe(beforeFailedMail);
  const rotatedAgain = await owner.centerRegistrationIntent.findFirstOrThrow({ where: { id: beforeResend.id } });
  expect(rotatedAgain.tokenHash).not.toBe(hashBeforeFailure);
  expect(rotatedAgain.usedAt).toBeNull();
  const queued = await owner.centerRegistrationIntent.findFirstOrThrow({ where: { adminEmail: fresh.email } });
  expect(queued.usedAt).toBeNull();
  expect(await owner.user.count({ where: { email: fresh.email } })).toBe(0);
  expect(await owner.center.count({ where: { email: fresh.centerEmail } })).toBe(0);
  await deliver();
  const afterFailure = await owner.centerRegistrationIntent.findFirstOrThrow({ where: { id: queued.id } });
  expect(afterFailure.usedAt).toBeNull();
  expect(afterFailure.deliveryStatus).not.toBe('SENT');
  expect(afterFailure.lastError === 'PROVIDER' || afterFailure.lastError === 'TIMEOUT').toBe(true);
  expect(await owner.user.count({ where: { email: fresh.email } })).toBe(0);
  expect(await owner.center.count({ where: { email: fresh.centerEmail } })).toBe(0);
});
