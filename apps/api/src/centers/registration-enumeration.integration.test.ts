import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { afterAll, expect, it } from 'vitest';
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
const nonce = `enum-${Date.now()}`;
const previous = {
  SMTP_HOST: process.env.SMTP_HOST,
  SMTP_PORT: process.env.SMTP_PORT,
  SMTP_FROM: process.env.SMTP_FROM,
  SMTP_SECURE: process.env.SMTP_SECURE,
  PASSWORD_RESET_ORIGIN: process.env.PASSWORD_RESET_ORIGIN,
  EMAIL_VERIFICATION_ORIGIN: process.env.EMAIL_VERIFICATION_ORIGIN,
};

function registration(suffix: string) {
  return {
    centerName: `Centre ${suffix}`,
    centerEmail: `centre-${nonce}-${suffix}@example.com`,
    centerPhone: `+2125228${suffix.length}00000`,
    city: 'Rabat',
    firstName: 'Sara',
    lastName: 'Alami',
    email: `${nonce}-${suffix}@example.com`,
    password: 'Correct-horse-1',
    confirmPassword: 'Correct-horse-1',
    acceptTerms: true,
    turnstileToken: 'test-register',
  };
}

async function boot(): Promise<{ app: INestApplication; call: (body: unknown, path?: string) => Promise<{ status: number; body: Record<string, unknown> | null }> }> {
  const current = await owner.$queryRaw<Array<{ name: string }>>`SELECT current_database() AS name`;
  if (current[0]?.name !== 'wasli_qa') throw new Error('Refusing registration tests outside wasli_qa');
  const app = await NestFactory.create(AppModule, { logger: false });
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  await app.listen(0, '127.0.0.1');
  const address = app.getHttpServer().address();
  if (!address || typeof address === 'string') throw new Error('Test server did not bind a port');
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  return {
    app,
    call: async (body, path = '/centers/registrations') => {
      const response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : null };
    },
  };
}

afterAll(async () => {
  await owner.centerRegistrationIntent.deleteMany({
    where: { OR: [{ adminEmail: { contains: nonce } }, { centerEmail: { contains: nonce } }] },
  });
  await owner.user.deleteMany({ where: { email: { contains: nonce } } });
  await owner.center.deleteMany({ where: { email: { contains: nonce } } });
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await owner.$disconnect();
});

it('returns the same acceptance when SMTP or the verification origin is unavailable', async () => {
  process.env.SMTP_HOST = '';
  process.env.SMTP_FROM = '';
  process.env.SMTP_PORT = '';
  process.env.EMAIL_VERIFICATION_ORIGIN = '';
  process.env.PASSWORD_RESET_ORIGIN = '';
  const unavailable = await boot();
  try {
    const created = await unavailable.call(registration('new'));
    const duplicate = await unavailable.call(registration('new'));
    const resend = await unavailable.call(
      { email: `${nonce}-new@example.com`, turnstileToken: 'test-register' },
      '/centers/registrations/resend',
    );
    expect(created.status).toBe(200);
    expect(duplicate.status).toBe(created.status);
    expect(duplicate.body).toEqual(created.body);
    expect(resend.body).toEqual(created.body);
    expect(created.body).toEqual({ status: 'accepted' });
    expect(await owner.user.count({ where: { email: { contains: nonce } } })).toBe(0);
    expect(await owner.centerRegistrationIntent.count({ where: { adminEmail: { contains: nonce } } })).toBe(0);
  } finally {
    await unavailable.app.close();
  }

  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_PORT = '9';
  process.env.SMTP_FROM = 'noreply@example.com';
  process.env.SMTP_SECURE = 'plain';
  process.env.PASSWORD_RESET_ORIGIN = 'http://localhost:3000';
  process.env.EMAIL_VERIFICATION_ORIGIN = '';
  const resetOnly = await boot();
  try {
    const created = await resetOnly.call(registration('reset-origin'));
    expect(created).toEqual({ status: 200, body: { status: 'accepted' } });
    expect(await owner.centerRegistrationIntent.count({ where: { adminEmail: `${nonce}-reset-origin@example.com` } })).toBe(0);
    expect(await owner.user.count({ where: { email: `${nonce}-reset-origin@example.com` } })).toBe(0);
  } finally {
    await resetOnly.app.close();
  }
}, 60_000);
