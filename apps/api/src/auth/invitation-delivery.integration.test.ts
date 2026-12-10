import { createHash } from 'node:crypto';
import net from 'node:net';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, expect, it } from 'vitest';
// @ts-expect-error dist/app.module.js has no declaration file.
import { AppModule } from '../../dist/app.module.js';
// @ts-expect-error compiled service has no declaration file.
import { InvitationService } from '../../dist/auth/invitation.service.js';
import { queuedInvitationToken } from './invitation-test-support.js';
import { createPrismaClient } from '../prisma/prisma-client.js';

function databaseName(value: string | undefined, label: string): void {
  if (!value) throw new Error(`${label} is required`);
  const name = new URL(value).pathname.replace(/^\//, '').split('?')[0] ?? '';
  if (name !== 'wasli_qa') throw new Error(`${label} is not the QA database`);
}

databaseName(process.env.DATABASE_URL, 'DATABASE_URL');
databaseName(process.env.APP_DATABASE_URL, 'APP_DATABASE_URL');

const owner = createPrismaClient(process.env.DATABASE_URL ?? '');
const nonce = `invite-mail-${Date.now()}`;
const password = 'Correct-horse-1';
const previousSmtp = {
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_FROM: process.env.SMTP_FROM,
  SMTP_SECURE: process.env.SMTP_SECURE,
  PASSWORD_RESET_ORIGIN: process.env.PASSWORD_RESET_ORIGIN,
};

type Sink = {
  port: number;
  messages: string[];
  refuse: { current: boolean };
  temporary: { current: boolean };
  close: () => Promise<void>;
};

function startSink(): Promise<Sink> {
  const messages: string[] = [];
  const refuse = { current: false };
  const temporary = { current: false };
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
          if (refuse.current && command.startsWith('RCPT TO')) socket.write('550 refused\r\n');
          else if (temporary.current && command.startsWith('MAIL FROM')) socket.write('421 later\r\n');
          else if (command === 'DATA') {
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
        refuse,
        temporary,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

let app: INestApplication;
let base = '';
let sink: Sink;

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

function worker(): InvitationService {
  return app.get(InvitationService);
}

async function deliver(now = new Date()) {
  return worker().processDue(now);
}

function tokenFrom(message: string): string {
  const match = message.match(/\/invite\?token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error('invitation link missing');
  return match[1];
}

beforeAll(async () => {
  const current = await owner.$queryRaw<Array<{ current_database: string }>>`SELECT current_database()`;
  if (current[0]?.current_database !== 'wasli_qa') throw new Error('refusing database');
  sink = await startSink();
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = String(sink.port);
  process.env.SMTP_FROM = 'noreply@example.com';
  process.env.SMTP_SECURE = 'plain';
  process.env.PASSWORD_RESET_ORIGIN = 'http://localhost:3000';
  app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  base = `http://127.0.0.1:${address.port}/api/v1`;
}, 60_000);

afterAll(async () => {
  await app?.close();
  await sink?.close();
  for (const [key, value] of Object.entries(previousSmtp)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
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

it('delivers one invitation by SMTP, hides the token, and retires a refused delivery', async () => {
  const created = await call('/centers/registrations', {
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
  expect(created.status).toBe(201);
  await owner.center.updateMany({ where: { email: { contains: nonce } }, data: { status: 'ACTIVE' } });
  const login = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-admin@example.com`, password } });
  expect(login.status).toBe(200);
  const token = String(login.body?.accessToken);
  const before = sink.messages.length;

  const parent = await call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Salma', lastName: 'Bennani', email: `${nonce}-parent@example.com` },
  });
  expect(parent.status).toBe(201);
  expect(parent.body?.status).toBe('invited');
  expect(parent.body?.delivery).toBe('pending');
  expect(parent.body?.setupToken).toBeUndefined();
  expect(JSON.stringify(parent.body)).not.toContain('/invite?');
  expect(sink.messages.length).toBe(before);
  const queued = await owner.invitationDelivery.findFirst({ where: { recipientEmail: `${nonce}-parent@example.com` } });
  expect(queued?.status).toBe('PENDING');
  expect(queued?.ciphertext).toBeTruthy();
  await deliver();
  expect(sink.messages.length).toBe(before + 1);
  const message = sink.messages.at(-1) ?? '';
  const setupToken = tokenFrom(message);
  expect(message).toContain(`Centre ${nonce}`);
  expect(message).toContain('parent');
  expect(message).toContain('http://localhost:3000/invite?token=');
  expect(message).toContain('7 jours');
  expect(message).not.toContain(password);
  const parentId = String(parent.body?.id);
  const membership = await owner.centerMembership.findFirst({ where: { userId: parentId, role: 'PARENT', deletedAt: null } });
  expect(membership?.status).toBe('INVITED');
  const invitation = await owner.centerInvitation.findFirst({ where: { userId: parentId, revokedAt: null, usedAt: null } });
  const hash = createHash('sha256').update(setupToken).digest('hex');
  expect(invitation?.tokenHash).toBe(hash);
  expect(invitation?.tokenHash).not.toBe(setupToken);
  const note = await owner.notification.findFirst({ where: { userId: parentId } });
  expect(note?.body ?? '').not.toContain(setupToken);
  expect(JSON.stringify(note?.payload ?? {})).not.toContain(setupToken);
  expect(await owner.notificationOutbox.count({ where: { notification: { userId: parentId } } })).toBe(0);

  const preview = await call('/auth/invitations/preview', { method: 'POST', body: { token: setupToken } });
  expect(preview.status).toBe(200);
  expect(preview.body?.centerName).toBe(`Centre ${nonce}`);
  expect(preview.body?.role).toBe('PARENT');

  sink.refuse.current = true;
  const refused = await call('/directory/teachers', {
    method: 'POST',
    token,
    body: { firstName: 'Nadia', lastName: 'Alaoui', email: `${nonce}-teacher@example.com` },
  });
  expect(refused.status).toBe(201);
  expect(refused.body?.delivery).toBe('pending');
  expect(refused.body?.setupToken).toBeUndefined();
  expect(JSON.stringify(refused.body)).not.toContain('/invite?');
  await deliver();
  const refusedUser = await owner.user.findUnique({ where: { email: `${nonce}-teacher@example.com` } });
  expect(refusedUser).toBeTruthy();
  expect((await owner.centerMembership.findFirst({ where: { userId: refusedUser?.id, role: 'TEACHER' } }))?.status).toBe('INVITED');
  expect(await owner.centerInvitation.count({
    where: { userId: refusedUser?.id, usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
  })).toBe(0);
  expect(await owner.invitationDelivery.count({ where: { recipientEmail: `${nonce}-teacher@example.com`, ciphertext: { not: null } } })).toBe(0);

  sink.refuse.current = false;
  const teacher = await call('/directory/teachers', {
    method: 'POST',
    token,
    body: { firstName: 'Nadia', lastName: 'Alaoui', email: `${nonce}-teacher@example.com` },
  });
  expect(teacher.status).toBe(201);
  expect(teacher.body?.delivery).toBe('pending');
  expect(teacher.body?.setupToken).toBeUndefined();
  await deliver();
  expect(sink.messages.filter((item) => item.includes(`${nonce}-teacher@example.com`)).length).toBe(1);
  const teacherToken = tokenFrom(sink.messages.at(-1) ?? '');
  const teacherMembership = await owner.centerMembership.findFirst({
    where: { userId: String(teacher.body?.id), role: 'TEACHER', deletedAt: null },
  });
  expect(teacherMembership?.status).toBe('INVITED');

  const accepted = await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: teacherToken, password, confirmPassword: password },
  });
  expect(accepted.status).toBe(200);
  expect((await owner.centerMembership.findFirst({ where: { userId: String(teacher.body?.id), role: 'TEACHER' } }))?.status).toBe('ACTIVE');
  const reused = await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: teacherToken, password, confirmPassword: password },
  });
  expect(reused.status).toBe(400);
  expect(reused.body?.code).toBe('INVALID_INVITATION');
});

it('keeps the previous invitation when a reissue cannot be delivered', async () => {
  const created = await call('/centers/registrations', {
    method: 'POST',
    body: {
      centerName: `Centre ${nonce} reissue`,
      centerEmail: `centre-${nonce}-reissue@example.com`,
      centerPhone: '+212522000222',
      city: 'Rabat',
      firstName: 'Sara',
      lastName: 'Alami',
      email: `${nonce}-reissue-admin@example.com`,
      password,
      confirmPassword: password,
    },
  });
  expect(created.status).toBe(201);
  await owner.center.updateMany({ where: { email: `centre-${nonce}-reissue@example.com` }, data: { status: 'ACTIVE' } });
  const login = await call('/auth/login', {
    method: 'POST',
    body: { identifier: `${nonce}-reissue-admin@example.com`, password },
  });
  expect(login.status).toBe(200);
  const token = String(login.body?.accessToken);
  const email = `${nonce}-reissue-parent@example.com`;
  const issue = () => call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Salma', lastName: 'Bennani', email },
  });
  const preview = (setupToken: string) => call('/auth/invitations/preview', { method: 'POST', body: { token: setupToken } });
  const parentId = async () => String((await owner.user.findUnique({ where: { email } }))?.id);
  const usable = async () => owner.centerInvitation.count({
    where: { userId: await parentId(), usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
  });

  const hashOf = (value: string) => createHash('sha256').update(value).digest('hex');
  sink.refuse.current = false;
  sink.temporary.current = false;
  const first = await issue();
  expect(first.status).toBe(201);
  expect(first.body?.status).toBe('invited');
  expect(first.body?.delivery).toBe('pending');
  expect(first.body?.setupToken).toBeUndefined();
  expect(JSON.stringify(first.body)).not.toContain('/invite?');
  await deliver();
  const firstToken = tokenFrom(sink.messages.at(-1) ?? '');
  expect(sink.messages.at(-1)).toContain('Message-ID:');
  expect((await preview(firstToken)).status).toBe(200);
  expect(await usable()).toBe(1);

  const reissued = await issue();
  expect(reissued.status).toBe(201);
  expect(reissued.body?.delivery).toBe('pending');
  expect(reissued.body?.setupToken).toBeUndefined();
  expect((await preview(firstToken)).status).toBe(200);
  await deliver();
  const secondToken = tokenFrom(sink.messages.at(-1) ?? '');
  expect(secondToken).not.toBe(firstToken);
  expect((await preview(firstToken)).body?.code).toBe('INVALID_INVITATION');
  expect(await owner.centerInvitation.count({ where: { userId: await parentId(), tokenHash: hashOf(secondToken), revokedAt: null, usedAt: null } })).toBe(1);
  expect(await usable()).toBe(1);
  expect((await owner.invitationDelivery.findFirst({ where: { recipientEmail: email, status: 'SENT' }, orderBy: { createdAt: 'desc' } }))?.ciphertext).toBeNull();

  sink.refuse.current = true;
  const failed = await issue();
  const failedAgain = await issue();
  expect(failed.status).toBe(201);
  expect(failed.body?.delivery).toBe('pending');
  expect(failed.body?.setupToken).toBeUndefined();
  expect(failedAgain.status).toBe(201);
  expect(failedAgain.body?.setupToken).toBeUndefined();
  await deliver();
  expect((await preview(secondToken)).status).toBe(200);
  expect(await usable()).toBe(1);
  expect((await owner.centerMembership.findFirst({ where: { userId: await parentId(), role: 'PARENT' } }))?.status).toBe('INVITED');

  sink.refuse.current = false;
  const replaced = await issue();
  expect(replaced.status).toBe(201);
  await deliver();
  const thirdToken = tokenFrom(sink.messages.at(-1) ?? '');
  expect(await owner.centerInvitation.count({ where: { tokenHash: hashOf(secondToken), revokedAt: { not: null } } })).toBe(1);
  expect(await owner.centerInvitation.count({ where: { tokenHash: hashOf(thirdToken), revokedAt: null, usedAt: null } })).toBe(1);
  expect(await usable()).toBe(1);

  await owner.centerInvitation.updateMany({
    where: { userId: await parentId(), tokenHash: hashOf(thirdToken) },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  const expired = await preview(thirdToken);
  expect(expired.status).toBe(400);
  expect(expired.body?.code).toBe('INVALID_INVITATION');

  const afterExpiry = await issue();
  expect(afterExpiry.status).toBe(201);
  await deliver();
  const fourthToken = tokenFrom(sink.messages.at(-1) ?? '');
  expect(await owner.centerInvitation.count({ where: { tokenHash: hashOf(thirdToken), expiresAt: { lt: new Date() } } })).toBe(1);
  expect(await owner.centerInvitation.count({ where: { tokenHash: hashOf(fourthToken), revokedAt: null, usedAt: null } })).toBe(1);
  expect(await usable()).toBe(1);

  await owner.centerInvitation.updateMany({
    where: { userId: await parentId(), tokenHash: hashOf(fourthToken) },
    data: { revokedAt: new Date() },
  });
  const revoked = await preview(fourthToken);
  expect(revoked.status).toBe(400);
  expect(revoked.body?.code).toBe('INVALID_INVITATION');
  sink.refuse.current = true;
  const failedAfterRevoke = await issue();
  expect(failedAfterRevoke.status).toBe(201);
  expect(failedAfterRevoke.body?.delivery).toBe('pending');
  await deliver();
  expect(await owner.centerInvitation.count({ where: { tokenHash: hashOf(fourthToken), revokedAt: { not: null } } })).toBe(1);
  expect(await usable()).toBe(0);
  sink.refuse.current = false;
  const recovered = await issue();
  expect(recovered.status).toBe(201);
  expect(recovered.body?.setupToken).toBeUndefined();
  await deliver();
  const recoveredToken = tokenFrom(sink.messages.at(-1) ?? '');
  const accepted = await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: recoveredToken, password, confirmPassword: password },
  });
  expect(accepted.status).toBe(200);
  expect((await owner.centerMembership.findFirst({ where: { userId: await parentId(), role: 'PARENT' } }))?.status).toBe('ACTIVE');
  const reused = await call('/auth/invitations/accept', {
    method: 'POST',
    body: { token: recoveredToken, password, confirmPassword: password },
  });
  expect(reused.status).toBe(400);
  expect(reused.body?.code).toBe('INVALID_INVITATION');
  expect(await usable()).toBe(0);
});

it('commits the invitation before SMTP and recovers when finalization fails', async () => {
  const created = await call('/centers/registrations', {
    method: 'POST',
    body: {
      centerName: `Centre ${nonce} durable`,
      centerEmail: `centre-${nonce}-durable@example.com`,
      centerPhone: '+212522000333',
      city: 'Rabat',
      firstName: 'Sara',
      lastName: 'Alami',
      email: `${nonce}-durable-admin@example.com`,
      password,
      confirmPassword: password,
    },
  });
  expect(created.status).toBe(201);
  await owner.center.updateMany({ where: { email: `centre-${nonce}-durable@example.com` }, data: { status: 'ACTIVE' } });
  const center = await owner.center.findFirstOrThrow({ where: { email: `centre-${nonce}-durable@example.com` } });
  const admin = await owner.user.findUniqueOrThrow({ where: { email: `${nonce}-durable-admin@example.com` } });
  const rollbackEmail = `${nonce}-rollback@example.com`;
  await expect(owner.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true)`;
    await worker().provision(tx, {
      centerId: center.id,
      actorUserId: admin.id,
      role: 'PARENT',
      firstName: 'No',
      lastName: 'Commit',
      email: rollbackEmail,
    });
    throw new Error('COMMIT_BLOCKED');
  })).rejects.toThrow('COMMIT_BLOCKED');
  expect(await owner.user.count({ where: { email: rollbackEmail } })).toBe(0);
  expect(await owner.invitationDelivery.count({ where: { recipientEmail: rollbackEmail } })).toBe(0);

  const login = await call('/auth/login', { method: 'POST', body: { identifier: `${nonce}-durable-admin@example.com`, password } });
  const token = String(login.body?.accessToken);
  const email = `${nonce}-durable-parent@example.com`;
  const issue = () => call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Salma', lastName: 'Bennani', email },
  });
  const preview = (value: string) => call('/auth/invitations/preview', { method: 'POST', body: { token: value } });
  const createdParent = await issue();
  expect(createdParent.status).toBe(201);
  expect(createdParent.body?.delivery).toBe('pending');
  const queuedToken = await queuedInvitationToken(owner, email);
  expect(JSON.stringify(createdParent.body)).not.toContain(queuedToken);
  sink.temporary.current = true;
  const before = sink.messages.length;
  await deliver();
  expect(sink.messages.length).toBe(before);
  const waiting = await owner.invitationDelivery.findFirstOrThrow({ where: { recipientEmail: email }, orderBy: { createdAt: 'desc' } });
  expect(waiting.status).toBe('PENDING');
  expect(waiting.lastError).toBe('PROVIDER');
  expect(waiting.ciphertext).toBeTruthy();
  expect((await preview(queuedToken)).status).toBe(200);
  sink.temporary.current = false;
  await deliver(new Date(Date.now() + 20_000));
  const sent = tokenFrom(sink.messages.at(-1) ?? '');
  expect(sent).toBe(queuedToken);
  expect((await owner.invitationDelivery.findFirstOrThrow({ where: { id: waiting.id } })).ciphertext).toBeNull();
  expect((await owner.centerInvitation.findUniqueOrThrow({ where: { id: waiting.invitationId } })).deliveryState).toBe('DELIVERED');
  const retryEmail = `${nonce}-durable-retry@example.com`;
  expect((await call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Nada', lastName: 'Bennani', email: retryEmail },
  })).status).toBe(201);
  const retryJob = await owner.invitationDelivery.findFirstOrThrow({ where: { recipientEmail: retryEmail } });
  await owner.invitationDelivery.update({ where: { id: retryJob.id }, data: { attemptCount: 4 } });
  sink.temporary.current = true;
  await deliver(new Date(Date.now() + 20_000));
  const exhausted = await owner.invitationDelivery.findUniqueOrThrow({ where: { id: retryJob.id } });
  expect(exhausted.status).toBe('FAILED');
  expect(exhausted.ciphertext).toBeNull();
  expect((await owner.centerInvitation.findUniqueOrThrow({ where: { id: retryJob.invitationId } })).deliveryState).toBe('FAILED');
  sink.temporary.current = false;

  const reissue = await issue();
  expect(reissue.status).toBe(201);
  worker().finalizeBarrier = async () => {
    throw new Error('FINALIZE_BLOCKED');
  };
  try {
    await deliver();
    const blocked = await owner.invitationDelivery.findFirstOrThrow({ where: { recipientEmail: email, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
    expect(blocked.ciphertext).toBeTruthy();
    expect((await preview(sent)).status).toBe(200);
    expect((await owner.centerInvitation.findUniqueOrThrow({ where: { id: blocked.invitationId } })).deliveryState).toBe('PENDING');
  } finally {
    worker().finalizeBarrier = null;
  }
  await deliver(new Date(Date.now() + 20_000));
  const replaced = tokenFrom(sink.messages.at(-1) ?? '');
  expect(replaced).not.toBe(sent);
  expect((await preview(sent)).body?.code).toBe('INVALID_INVITATION');
  expect(await owner.centerInvitation.count({
    where: {
      tokenHash: createHash('sha256').update(replaced).digest('hex'),
      revokedAt: null,
      usedAt: null,
      deliveryState: 'DELIVERED',
    },
  })).toBe(1);
  const finalized = await owner.invitationDelivery.findFirstOrThrow({ where: { recipientEmail: email, status: 'SENT' }, orderBy: { createdAt: 'desc' } });
  expect(finalized.ciphertext).toBeNull();
  expect(finalized.nonce).toBeNull();

  const duplicateEmail = `${nonce}-durable-duplicate@example.com`;
  expect((await call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Lina', lastName: 'Bennani', email: duplicateEmail },
  })).status).toBe(201);
  const duplicateBefore = sink.messages.length;
  const now = new Date();
  await Promise.all([deliver(now), deliver(now)]);
  expect(sink.messages.filter((message) => message.includes(duplicateEmail))).toHaveLength(1);

  const concurrentEmail = `${nonce}-durable-concurrent@example.com`;
  const concurrent = () => call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Omar', lastName: 'Bennani', email: concurrentEmail },
  });
  expect((await concurrent()).status).toBe(201);
  const [firstConcurrent, secondConcurrent] = await Promise.all([concurrent(), concurrent()]);
  expect(firstConcurrent.status).toBe(201);
  expect(secondConcurrent.status).toBe(201);
  await deliver(new Date(Date.now() + 20_000));
  const concurrentUser = await owner.user.findUniqueOrThrow({ where: { email: concurrentEmail } });
  expect(await owner.centerInvitation.count({
    where: { userId: concurrentUser.id, usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
  })).toBe(1);

  const sealedEmail = `${nonce}-durable-sealed@example.com`;
  expect((await call('/directory/parents', {
    method: 'POST',
    token,
    body: { firstName: 'Amal', lastName: 'Bennani', email: sealedEmail },
  })).status).toBe(201);
  const sealed = await owner.invitationDelivery.findFirstOrThrow({ where: { recipientEmail: sealedEmail } });
  await owner.invitationDelivery.update({
    where: { id: sealed.id },
    data: { ciphertext: Uint8Array.from(Buffer.alloc(32, 3)), nonce: Uint8Array.from(Buffer.alloc(12, 4)) },
  });
  await deliver(new Date(Date.now() + 20_000));
  const held = await owner.invitationDelivery.findUniqueOrThrow({ where: { id: sealed.id } });
  expect(held.status).toBe('PENDING');
  expect(held.lastError).toBe('DECRYPT_FAILED');
  expect(held.ciphertext).toBeTruthy();
  expect((await owner.centerInvitation.findUniqueOrThrow({ where: { id: sealed.invitationId } })).revokedAt).toBeNull();
});
