import { describe, expect, it } from 'vitest';
import {
  UnconfiguredPushTransport,
  canClaim,
  processOutbox,
  sanitizeDeliveryError,
  type DueOutbox,
  type OutboxStore,
  type PushTransport,
} from './outbox-delivery.js';

function row(overrides: Partial<DueOutbox> = {}): DueOutbox {
  return {
    id: 'outbox-1',
    notificationId: 'notice-1',
    attemptCount: 0,
    nextAttemptAt: new Date('2026-12-03T14:00:00.000Z'),
    status: 'PENDING',
    title: 'Prêt',
    body: 'Le code est disponible.',
    userId: 'parent-1',
    ...overrides,
  };
}

function memoryStore(rows: DueOutbox[]): OutboxStore & { rows: DueOutbox[] } {
  return {
    rows,
    async due(now, limit) {
      return rows
        .filter((item) => item.status === 'PENDING' && item.nextAttemptAt.getTime() <= now.getTime())
        .slice(0, limit)
        .map((item) => ({ ...item }));
    },
    async claim(id, attemptCount) {
      const item = rows.find((candidate) => candidate.id === id && candidate.status === 'PENDING' && candidate.attemptCount === attemptCount);
      if (!item) return false;
      item.attemptCount += 1;
      item.status = 'PENDING';
      return true;
    },
    async markSent(id) {
      const item = rows.find((candidate) => candidate.id === id);
      if (item) item.status = 'SENT';
    },
    async markRetry(id, attemptCount, nextAttemptAt, lastError, status) {
      const item = rows.find((candidate) => candidate.id === id);
      if (!item) return;
      item.attemptCount = attemptCount;
      item.nextAttemptAt = nextAttemptAt;
      item.status = status;
      item.title = lastError;
    },
  };
}

describe('outbox delivery', () => {
  const now = new Date('2026-12-03T14:00:00.000Z');

  it('sends a due row once and ignores a second claim', async () => {
    const store = memoryStore([row()]);
    let sends = 0;
    const transport: PushTransport = {
      async send() {
        sends += 1;
      },
    };
    const [first, second] = await Promise.all([
      processOutbox(store, transport, now),
      processOutbox(store, transport, now),
    ]);
    expect(first.sent + second.sent).toBe(1);
    expect(sends).toBe(1);
    expect(store.rows[0]?.status).toBe('SENT');
  });

  it('keeps a failed delivery pending until the attempt limit', async () => {
    const store = memoryStore([row()]);
    const transport = new UnconfiguredPushTransport();
    const result = await processOutbox(store, transport, now);
    expect(result.failed).toBe(1);
    expect(store.rows[0]?.status).toBe('PENDING');
    expect(store.rows[0]?.attemptCount).toBe(1);
    expect(store.rows[0]?.title).toBe('PUSH_PROVIDER_UNCONFIGURED');
    expect(canClaim(store.rows[0]!, now)).toBe(false);
  });

  it('marks the row failed after the last attempt and hides sensitive errors', async () => {
    const store = memoryStore([row({ attemptCount: 4 })]);
    const transport: PushTransport = {
      async send() {
        throw new Error('Bearer secret-token rejected for parent@example.com');
      },
    };
    await processOutbox(store, transport, now);
    expect(store.rows[0]?.status).toBe('FAILED');
    expect(store.rows[0]?.title).toBe('DELIVERY_FAILED');
    expect(sanitizeDeliveryError(new Error('mailbox parent@example.com missing'))).toBe('mailbox [redacted] missing');
  });
});
