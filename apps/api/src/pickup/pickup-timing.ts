import { ACTIVE_PICKUP_STATUSES, type PickupStatus } from '@wasli/shared';

const DEFAULT_LEAD_MINUTES = 15;
const DEFAULT_EXPIRY_MINUTES = 120;

export function planPickupWindow(input: {
  now: Date;
  scheduledEndAt: Date;
  leadMinutes?: number | null;
  expiryMinutes?: number | null;
}): { eligibleAt: Date; expiresAt: Date; status: 'SCHEDULED' | 'NOTIFIED' } {
  const leadMinutes = input.leadMinutes ?? DEFAULT_LEAD_MINUTES;
  const expiryMinutes = input.expiryMinutes ?? DEFAULT_EXPIRY_MINUTES;
  const eligibleAt = new Date(input.scheduledEndAt.getTime() - leadMinutes * 60_000);
  return {
    eligibleAt,
    expiresAt: new Date(input.now.getTime() + expiryMinutes * 60_000),
    status: input.now >= eligibleAt ? 'NOTIFIED' : 'SCHEDULED',
  };
}

export function duePickupStatus(input: {
  status: PickupStatus;
  eligibleAt: Date | null;
  expiresAt: Date | null;
  now: Date;
}): 'EXPIRED' | 'NOTIFIED' | null {
  const active = (ACTIVE_PICKUP_STATUSES as readonly string[]).includes(input.status);
  if (active && input.expiresAt && input.expiresAt <= input.now) {
    return 'EXPIRED';
  }
  if (
    (input.status === 'PENDING' || input.status === 'SCHEDULED') &&
    input.eligibleAt &&
    input.eligibleAt <= input.now
  ) {
    return 'NOTIFIED';
  }
  return null;
}
