import { describe, expect, it } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { assertReady, HealthService, type ReadinessReport } from './health.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

function config(values: Record<string, string | number | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as ConfigService;
}

function service(
  ping: () => Promise<void>,
  values: Record<string, string | number | undefined>,
  probeRedis?: () => Promise<void>,
): HealthService {
  const health = new HealthService({ ping } as PrismaService, config(values));
  if (probeRedis) health.probeRedis = probeRedis;
  return health;
}

const secretUrl = 'rediss://cache-user:super-secret-password@cache.internal:6379';

describe('HealthService', () => {
  it('reports liveness without dependency or configuration details', () => {
    const report = service(async () => undefined, {
      APP_ENV: 'staging',
      REDIS_URL: secretUrl,
      SMTP_HOST: 'smtp.internal.example',
      TURNSTILE_SECRET_KEY: 'turnstile-secret-value',
    }).live();
    const serialized = JSON.stringify(report);
    expect(report).toEqual({ status: 'ok', service: 'wasli-api', environment: 'staging' });
    expect(serialized).not.toContain('database');
    expect(serialized).not.toContain('redis');
    expect(serialized).not.toContain('smtp');
    expect(serialized).not.toContain(secretUrl);
    expect(serialized).not.toContain('super-secret-password');
    expect(serialized).not.toContain('smtp.internal.example');
    expect(serialized).not.toContain('turnstile-secret-value');
  });

  it('reports the database as up and leaves Redis unrequired in development', async () => {
    let probed = false;
    const report = await service(async () => undefined, { APP_ENV: 'development', NODE_ENV: 'development' }, async () => {
      probed = true;
    }).ready();
    expect(report).toMatchObject({
      status: 'ok',
      database: 'up',
      redis: 'not_required',
      integrations: { smtp: 'unconfigured', captcha: 'unconfigured' },
    });
    expect(probed).toBe(false);
  });

  it('reports the database as down without copying the driver error', async () => {
    const report = await service(async () => {
      throw new Error(`connection refused ${secretUrl}`);
    }, { APP_ENV: 'development' }).ready();
    expect(report.database).toBe('down');
    expect(report.status).toBe('error');
    expect(JSON.stringify(report)).not.toContain(secretUrl);
    expect(JSON.stringify(report)).not.toContain('connection refused');
  });

  it('does not describe SMTP or CAPTCHA as operational when only settings are present', async () => {
    const report = await service(async () => undefined, {
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      LOGIN_RATE_LIMIT_STORE: 'redis',
      REDIS_URL: secretUrl,
      SMTP_HOST: 'smtp.internal.example',
      SMTP_PORT: 587,
      SMTP_USER: 'mailer',
      SMTP_PASSWORD: 'staging-smtp-secret-value',
      SMTP_FROM: 'noreply@staging.example',
      EMAIL_VERIFICATION_ORIGIN: 'https://app.staging.example',
      PASSWORD_RESET_ORIGIN: 'https://reset.staging.example',
      INVITATION_DELIVERY_KEY: 'delivery-key',
      TURNSTILE_SECRET_KEY: 'turnstile-secret-value',
      TURNSTILE_ALLOWED_HOSTNAMES: 'app.staging.example',
    }, async () => undefined).ready();
    expect(report.status).toBe('ok');
    expect(report.redis).toBe('up');
    expect(report.integrations).toEqual({ smtp: 'configured', captcha: 'configured' });
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('operational');
    expect(serialized).not.toContain('delivered');
    expect(serialized).not.toContain('smtp.internal.example');
    expect(serialized).not.toContain('staging-smtp-secret-value');
    expect(serialized).not.toContain('turnstile-secret-value');
    expect(serialized).not.toContain('delivery-key');
    expect(serialized).not.toContain('app.staging.example');
    expect(serialized).not.toContain(secretUrl);
  });

  it('hides Redis failures and keeps SMTP unconfigured when a delivery setting is missing', async () => {
    const report = await service(
      async () => undefined,
      {
        APP_ENV: 'production',
        NODE_ENV: 'production',
        LOGIN_RATE_LIMIT_STORE: 'redis',
        REDIS_URL: secretUrl,
        SMTP_HOST: 'smtp.internal.example',
        SMTP_FROM: 'noreply@staging.example',
      },
      async () => {
        throw new Error(`redis down ${secretUrl}`);
      },
    ).ready();
    expect(report.redis).toBe('down');
    expect(report.status).toBe('error');
    expect(report.integrations.smtp).toBe('unconfigured');
    expect(JSON.stringify(report)).not.toContain(secretUrl);
    expect(JSON.stringify(report)).not.toContain('smtp.internal.example');
  });

  it('turns a down readiness report into an HTTP 503 without hidden fields', () => {
    const report: ReadinessReport = {
      status: 'error',
      service: 'wasli-api',
      database: 'down',
      redis: 'down',
      integrations: { smtp: 'unconfigured', captcha: 'unconfigured' },
    };
    expect(() => assertReady(report)).toThrow(ServiceUnavailableException);
  });
});
