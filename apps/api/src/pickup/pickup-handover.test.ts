import { describe, expect, it } from 'vitest';
import { handoverRefusal } from './pickup-handover.js';

const now = new Date('2026-12-11T16:00:00.000Z');

function verification(overrides: Partial<{ verifiedAt: Date | null; expiresAt: Date; attemptCount: number }> = {}) {
  return {
    verifiedAt: null,
    expiresAt: new Date(now.getTime() + 60_000),
    attemptCount: 0,
    ...overrides,
  };
}

describe('pickup handover', () => {
  it('allows a ready code that is unused, unexpired, and under the attempt limit', () => {
    expect(handoverRefusal({
      status: 'READY',
      verification: verification({ attemptCount: 4 }),
      maxAttempts: 5,
      now,
    })).toBeNull();
  });

  it('refuses a missing code, and a code that is not ready, before counting attempts', () => {
    expect(handoverRefusal({ status: 'READY', verification: null, maxAttempts: 5, now })).toBe('UNAVAILABLE');
    expect(handoverRefusal({
      status: 'PREPARING',
      verification: verification({ attemptCount: 9 }),
      maxAttempts: 5,
      now,
    })).toBe('UNAVAILABLE');
  });

  it('treats an already used or handed-over code as reused, even when it has also expired', () => {
    const expired = verification({ expiresAt: now, verifiedAt: now });
    expect(handoverRefusal({ status: 'READY', verification: expired, maxAttempts: 5, now })).toBe('REUSED');
    expect(handoverRefusal({
      status: 'HANDED_OVER',
      verification: verification({ expiresAt: new Date(now.getTime() - 1) }),
      maxAttempts: 5,
      now,
    })).toBe('REUSED');
  });

  it('expires a code at the exact timestamp before it checks the status or the attempt limit', () => {
    expect(handoverRefusal({
      status: 'PREPARING',
      verification: verification({ expiresAt: now, attemptCount: 5 }),
      maxAttempts: 5,
      now,
    })).toBe('EXPIRED');
    expect(handoverRefusal({
      status: 'READY',
      verification: verification({ expiresAt: new Date(now.getTime() - 1), attemptCount: 5 }),
      maxAttempts: 5,
      now,
    })).toBe('EXPIRED');
  });

  it('locks the code once the attempt count reaches the limit', () => {
    expect(handoverRefusal({
      status: 'READY',
      verification: verification({ attemptCount: 5 }),
      maxAttempts: 5,
      now,
    })).toBe('LOCKED');
  });
});
