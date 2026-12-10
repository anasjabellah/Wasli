export const maxDeliveryAttempts = 5;

export type OutboxStatus = 'PENDING' | 'SENT' | 'FAILED' | 'DELIVERED';

export type DueOutbox = {
  id: string;
  notificationId: string;
  attemptCount: number;
  nextAttemptAt: Date;
  status: OutboxStatus;
  title: string;
  body: string;
  userId: string;
};

export type PushMessage = {
  notificationId: string;
  title: string;
  body: string;
  userId: string;
};

export interface PushTransport {
  send(message: PushMessage): Promise<void>;
}

export class UnconfiguredPushTransport implements PushTransport {
  async send(): Promise<void> {
    throw new Error('PUSH_PROVIDER_UNCONFIGURED');
  }
}

export class DeliveryRejected extends Error {
  readonly permanent: boolean;

  constructor(permanent: boolean) {
    super('DELIVERY_REJECTED');
    this.permanent = permanent;
  }
}

const pinPattern = /\b\d{6}\b/;

export function messageExposesPin(message: Pick<PushMessage, 'title' | 'body'>): boolean {
  return pinPattern.test(message.title) || pinPattern.test(message.body);
}

export interface OutboxStore {
  due(now: Date, limit: number): Promise<DueOutbox[]>;
  claim(id: string, attemptCount: number, now: Date): Promise<boolean>;
  markSent(id: string): Promise<void>;
  markRetry(id: string, attemptCount: number, nextAttemptAt: Date, lastError: string, status: 'PENDING' | 'FAILED'): Promise<void>;
}

export function backoff(attemptCount: number, now: Date): Date {
  const seconds = Math.min(60 * 60, 15 * 2 ** Math.max(0, attemptCount - 1));
  return new Date(now.getTime() + seconds * 1000);
}

export function sanitizeDeliveryError(error: unknown): string {
  const raw = error instanceof Error ? error.message : 'DELIVERY_FAILED';
  if (/key|secret|token|password|bearer|authorization/i.test(raw)) return 'DELIVERY_FAILED';
  const cleaned = raw.replace(/[\w.+-]+@[\w.-]+/g, '[redacted]').replace(/\s+/g, ' ').trim();
  return (cleaned || 'DELIVERY_FAILED').slice(0, 180);
}

export function canClaim(row: Pick<DueOutbox, 'status' | 'attemptCount' | 'nextAttemptAt'>, now: Date): boolean {
  return row.status === 'PENDING' && row.attemptCount < maxDeliveryAttempts && row.nextAttemptAt.getTime() <= now.getTime();
}

export async function processOutbox(
  store: OutboxStore,
  transport: PushTransport,
  now: Date,
  limit = 20,
): Promise<{ sent: number; failed: number; skipped: number }> {
  const rows = await store.due(now, limit);
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const row of rows) {
    const expectedAttempt = row.attemptCount;
    if (!canClaim(row, now)) {
      skipped += 1;
      continue;
    }
    const claimed = await store.claim(row.id, expectedAttempt, now);
    if (!claimed) {
      skipped += 1;
      continue;
    }
    const attemptCount = expectedAttempt + 1;
    const message = {
      notificationId: row.notificationId,
      title: row.title,
      body: row.body,
      userId: row.userId,
    };
    try {
      if (messageExposesPin(message)) throw new DeliveryRejected(true);
      await transport.send(message);
      await store.markSent(row.id);
      sent += 1;
    } catch (error) {
      const permanent = error instanceof DeliveryRejected && error.permanent;
      const exhausted = permanent || attemptCount >= maxDeliveryAttempts;
      await store.markRetry(
        row.id,
        attemptCount,
        backoff(attemptCount, now),
        sanitizeDeliveryError(error),
        exhausted ? 'FAILED' : 'PENDING',
      );
      failed += 1;
    }
  }
  return { sent, failed, skipped };
}
