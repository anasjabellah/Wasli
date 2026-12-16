import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { CentersService } from './centers.service.js';

const payload = {
  centerName: 'Centre Atlas',
  centerEmail: 'centre@example.com',
  centerPhone: '+212522000111',
  city: 'Rabat',
  firstName: 'Sara',
  lastName: 'Alami',
  email: 'admin@example.com',
  password: 'Correct-horse-1',
  confirmPassword: 'Correct-horse-1',
  acceptTerms: true as const,
  turnstileToken: 'widget',
};

function config(values: Record<string, string | number | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

describe('center registration responses', () => {
  it('returns the same acceptance without looking up an account when mail is not configured', async () => {
    let queried = false;
    const prisma = {
      withPlatformAccess: async () => {
        queried = true;
        return null;
      },
    };
    const passwords = { hash: async () => 'hash' };
    const service = new CentersService(prisma as never, passwords as never, config({ REGISTRATION_TIMING_FLOOR_MS: 0 }));
    await expect(service.register(payload)).resolves.toEqual({ status: 'accepted' });
    expect(queried).toBe(false);
  });

  it('does not use the password-reset origin for a verification link', async () => {
    let queried = false;
    const prisma = {
      withPlatformAccess: async () => {
        queried = true;
        return null;
      },
    };
    const service = new CentersService(prisma as never, { hash: async () => 'hash' } as never, config({
      REGISTRATION_TIMING_FLOOR_MS: 0,
      SMTP_HOST: '127.0.0.1',
      SMTP_FROM: 'noreply@example.com',
      PASSWORD_RESET_ORIGIN: 'http://localhost:3000',
    }));
    await expect(service.register(payload)).resolves.toEqual({ status: 'accepted' });
    expect(queried).toBe(false);
  });

  it('pads a duplicate and an unconfigured attempt to the same response floor', async () => {
    const prisma = {
      withPlatformAccess: async (fn: (tx: {
        user: { findFirst: () => Promise<{ id: string }> };
        center: { findFirst: () => Promise<null> };
        $queryRaw: () => Promise<never[]>;
      }) => Promise<unknown>) => fn({
        user: { findFirst: async () => ({ id: 'user-1' }) },
        center: { findFirst: async () => null },
        $queryRaw: async () => [],
      }),
    };
    const duplicate = new CentersService(prisma as never, { hash: async () => 'hash' } as never, config({
      REGISTRATION_TIMING_FLOOR_MS: 180,
      SMTP_HOST: '127.0.0.1',
      SMTP_FROM: 'noreply@example.com',
      EMAIL_VERIFICATION_ORIGIN: 'http://localhost:3000',
      INVITATION_DELIVERY_KEY: Buffer.alloc(32, 9).toString('base64'),
    }));
    const unconfigured = new CentersService(prisma as never, { hash: async () => 'hash' } as never, config({
      REGISTRATION_TIMING_FLOOR_MS: 180,
    }));
    const first = Date.now();
    await duplicate.register(payload);
    const duplicateMs = Date.now() - first;
    const second = Date.now();
    await unconfigured.register(payload);
    const unconfiguredMs = Date.now() - second;
    expect(duplicateMs).toBeGreaterThanOrEqual(160);
    expect(unconfiguredMs).toBeGreaterThanOrEqual(160);
    expect(Math.abs(duplicateMs - unconfiguredMs)).toBeLessThan(150);
  });
});
