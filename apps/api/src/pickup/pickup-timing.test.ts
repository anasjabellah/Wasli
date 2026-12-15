import { describe, expect, it } from 'vitest';
import { duePickupStatus, planPickupWindow } from './pickup-timing.js';

const now = new Date('2026-12-11T16:00:00.000Z');
const end = new Date('2026-12-11T17:30:00.000Z');

describe('pickup timing', () => {
  it('uses the center lead and expiry, and notifies once the lead window has opened', () => {
    const planned = planPickupWindow({ now, scheduledEndAt: end, leadMinutes: 90, expiryMinutes: 45 });
    expect(planned.eligibleAt.toISOString()).toBe('2026-12-11T16:00:00.000Z');
    expect(planned.expiresAt.toISOString()).toBe('2026-12-11T16:45:00.000Z');
    expect(planned.status).toBe('NOTIFIED');
  });

  it('keeps a request scheduled before the lead window and applies the default minutes', () => {
    const planned = planPickupWindow({ now, scheduledEndAt: end, leadMinutes: null, expiryMinutes: undefined });
    expect(planned.eligibleAt.toISOString()).toBe('2026-12-11T17:15:00.000Z');
    expect(planned.expiresAt.toISOString()).toBe('2026-12-11T18:00:00.000Z');
    expect(planned.status).toBe('SCHEDULED');
    const immediate = planPickupWindow({ now, scheduledEndAt: end, leadMinutes: 0 });
    expect(immediate.eligibleAt.toISOString()).toBe(end.toISOString());
    expect(immediate.status).toBe('SCHEDULED');
  });

  it('expires an active request before it can be notified', () => {
    expect(duePickupStatus({
      status: 'SCHEDULED',
      eligibleAt: now,
      expiresAt: now,
      now,
    })).toBe('EXPIRED');
    expect(duePickupStatus({
      status: 'READY',
      eligibleAt: null,
      expiresAt: new Date(now.getTime() - 1),
      now,
    })).toBe('EXPIRED');
  });

  it('notifies a pending or scheduled request when it becomes eligible', () => {
    expect(duePickupStatus({
      status: 'PENDING',
      eligibleAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
      now,
    })).toBe('NOTIFIED');
    expect(duePickupStatus({
      status: 'SCHEDULED',
      eligibleAt: new Date(now.getTime() - 1),
      expiresAt: null,
      now,
    })).toBe('NOTIFIED');
  });

  it('leaves terminal, already notified, and future requests unchanged', () => {
    expect(duePickupStatus({
      status: 'NOTIFIED',
      eligibleAt: now,
      expiresAt: new Date(now.getTime() + 60_000),
      now,
    })).toBeNull();
    expect(duePickupStatus({
      status: 'HANDED_OVER',
      eligibleAt: now,
      expiresAt: now,
      now,
    })).toBeNull();
    expect(duePickupStatus({
      status: 'PREPARING',
      eligibleAt: now,
      expiresAt: new Date(now.getTime() + 1),
      now,
    })).toBeNull();
    expect(duePickupStatus({
      status: 'PENDING',
      eligibleAt: null,
      expiresAt: new Date(now.getTime() + 1),
      now,
    })).toBeNull();
  });
});
