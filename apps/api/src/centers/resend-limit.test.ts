import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { FailingRateLimitStore, MemoryRateLimitStore } from '../auth/rate-limit-store.js';
import { CentersService } from './centers.service.js';
import { ResendLimiter } from './resend-limit.js';

const hmac = 'test-login-rate-limit-hmac-key-32';
const email = 'Parent@Example.com';

function config(values: Record<string, string | number | undefined> = {}): ConfigService {
  return { get: (key: string) => values[key] } as ConfigService;
}

describe('distributed resend limits', () => {
  it('shares one counter across instances and expires it', async () => {
    let clock = 0;
    const store = new MemoryRateLimitStore(() => clock);
    const first = new ResendLimiter(store, hmac);
    const second = new ResendLimiter(store, hmac);
    const results = await Promise.all([
      first.consume(email),
      second.consume('parent@example.com'),
      first.consume(' parent@example.com '),
      second.consume(email),
      first.consume(email),
    ]);
    expect(results.filter((result) => result === 'allowed')).toHaveLength(3);
    expect(results.filter((result) => result === 'limited')).toHaveLength(2);
    expect(await second.consume('other@example.com')).toBe('allowed');
    clock += 60 * 60 * 1000 + 1;
    expect(await first.consume(email)).toBe('allowed');
    const saved = store.keys().join(' ');
    expect(saved).not.toContain('parent');
    expect(saved).not.toContain('example.com');
    expect(saved).toMatch(/rl:v1:resend:[0-9a-f]{64}/);
  });

  it('fails closed when the shared store is unavailable', async () => {
    const limiter = new ResendLimiter(new FailingRateLimitStore(), hmac);
    await expect(limiter.consume(email)).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(limiter.consume(email)).rejects.toMatchObject({
      response: { code: 'RATE_LIMIT_UNAVAILABLE' },
    });
    const production = ResendLimiter.fromConfig(config({ NODE_ENV: 'production' }));
    await expect(production.consume(email)).rejects.toMatchObject({
      response: { code: 'RATE_LIMIT_UNAVAILABLE' },
    });
    const staging = ResendLimiter.fromConfig(config({
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      LOGIN_RATE_LIMIT_STORE: 'memory',
      REDIS_URL: 'rediss://cache.internal:6379',
      LOGIN_RATE_LIMIT_HMAC_KEY: hmac,
    }));
    await expect(staging.consume(email)).rejects.toMatchObject({
      response: { code: 'RATE_LIMIT_UNAVAILABLE' },
    });
    const development = ResendLimiter.fromConfig(config({ APP_ENV: 'development', NODE_ENV: 'development' }));
    await expect(development.consume(email)).resolves.toBe('allowed');
  });

  it('does not let a fourth resend from another instance reach delivery', async () => {
    const store = new MemoryRateLimitStore(() => 0);
    const limiter = new ResendLimiter(store, hmac);
    let queries = 0;
    const prisma = {
      withPlatformAccess: async (fn: (tx: {
        centerRegistrationIntent: { findFirst: () => Promise<null> };
      }) => Promise<unknown>) => fn({
        centerRegistrationIntent: {
          findFirst: async () => {
            queries += 1;
            return null;
          },
        },
      }),
    };
    const values = {
      REGISTRATION_TIMING_FLOOR_MS: 0,
      SMTP_HOST: '127.0.0.1',
      SMTP_FROM: 'noreply@example.com',
      EMAIL_VERIFICATION_ORIGIN: 'http://localhost:3000',
      INVITATION_DELIVERY_KEY: Buffer.alloc(32, 4).toString('base64'),
    };
    const first = new CentersService(prisma as never, { hash: async () => 'hash' } as never, config(values), limiter);
    const second = new CentersService(prisma as never, { hash: async () => 'hash' } as never, config(values), limiter);
    expect(await first.resend(email)).toEqual({ status: 'accepted' });
    expect(await first.resend(email)).toEqual({ status: 'accepted' });
    expect(await second.resend(email)).toEqual({ status: 'accepted' });
    expect(queries).toBe(3);
    expect(await second.resend(email)).toEqual({ status: 'accepted' });
    expect(queries).toBe(3);
    const failing = new CentersService(
      prisma as never,
      { hash: async () => 'hash' } as never,
      config(values),
      new ResendLimiter(new FailingRateLimitStore(), hmac),
    );
    await expect(failing.resend('unknown@example.com')).rejects.toMatchObject({
      response: { code: 'RATE_LIMIT_UNAVAILABLE' },
    });
    expect(queries).toBe(3);
  });
});
