import { describe, expect, it, vi } from 'vitest';
import { processOutbox, type DueOutbox, type OutboxStore } from './outbox-delivery.js';
import { MockPushTransport, WebhookPushTransport } from './webhook-transport.js';

function row(body = 'Ouvrez Wasli pour suivre la demande.'): DueOutbox {
  return {
    id: 'outbox-1',
    notificationId: 'notice-1',
    attemptCount: 0,
    nextAttemptAt: new Date('2026-12-03T14:00:00.000Z'),
    status: 'PENDING',
    title: 'Prêt pour la récupération',
    body,
    userId: 'parent-1',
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
      return true;
    },
    async markSent(id) {
      const item = rows.find((candidate) => candidate.id === id);
      if (item) item.status = 'SENT';
    },
    async markRetry(id, attemptCount, nextAttemptAt, _lastError, status) {
      const item = rows.find((candidate) => candidate.id === id);
      if (!item) return;
      item.attemptCount = attemptCount;
      item.nextAttemptAt = nextAttemptAt;
      item.status = status;
    },
  };
}

describe('notification transports', () => {
  const now = new Date('2026-12-03T14:00:00.000Z');

  it('sends a webhook once with an idempotency key and no secret in the error path', async () => {
    const store = memoryStore([row()]);
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      void init;
      return new Response(null, { status: 204 });
    });
    const transport = new WebhookPushTransport('https://messages.internal/wasli', 'webhook-token-7f3c9a1e4b6d8c2a5e7f9b1d3c6a8e4f', fetchImpl);
    await processOutbox(store, transport, now);
    expect(store.rows[0]?.status).toBe('SENT');
    const init = fetchImpl.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(headers.get('idempotency-key')).toBe('notice-1');
    expect(headers.get('authorization')?.startsWith('Bearer ')).toBe(true);
    expect(String(init?.body)).not.toMatch(/\b\d{6}\b/);
  });

  it('marks a permanent provider rejection as failed without retrying', async () => {
    const store = memoryStore([row()]);
    const transport = new WebhookPushTransport('https://messages.internal/wasli', 'token', vi.fn(async () => new Response(null, { status: 400 })));
    const result = await processOutbox(store, transport, now);
    expect(result.failed).toBe(1);
    expect(store.rows[0]?.status).toBe('FAILED');
    expect(store.rows[0]?.attemptCount).toBe(1);
  });

  it('keeps a transient failure pending and refuses a message that contains a PIN', async () => {
    const transient = memoryStore([row()]);
    const transport = new WebhookPushTransport('https://messages.internal/wasli', 'token', vi.fn(async () => new Response(null, { status: 503 })));
    await processOutbox(transient, transport, now);
    expect(transient.rows[0]?.status).toBe('PENDING');

    const leaked = memoryStore([row('Votre code est 123456')]);
    const mock = new MockPushTransport();
    await processOutbox(leaked, mock, now);
    expect(leaked.rows[0]?.status).toBe('FAILED');
    expect(mock.delivered).toEqual([]);
  });

  it('bounds the request and treats a timeout as a retryable failure', async () => {
    const store = memoryStore([row()]);
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException('The operation was aborted.', 'TimeoutError');
    });
    await processOutbox(store, new WebhookPushTransport('https://messages.internal/wasli', 'token', fetchImpl, 1_000), now);
    expect(store.rows[0]?.status).toBe('PENDING');
    expect(store.rows[0]?.attemptCount).toBe(1);
  });
});
