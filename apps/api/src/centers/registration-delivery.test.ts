import { ConfigService } from '@nestjs/config';
import net from 'node:net';
import { describe, expect, it } from 'vitest';
import type { RegisterCenterPayload } from '@wasli/validation';
import { CentersService } from './centers.service.js';

type Row = Record<string, unknown> & {
  id: string;
  usedAt: Date | null;
  attemptCount: number;
  adminEmail: string;
  centerEmail: string;
  centerPhone: string;
  deliveryStatus: string;
  ciphertext: Uint8Array | null;
  lastError: string | null;
};

function config(values: Record<string, string | number | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as ConfigService;
}

function registration(suffix: string, phone: string): RegisterCenterPayload {
  return {
    centerName: `Centre ${suffix}`,
    centerEmail: `centre-${suffix}@example.com`,
    centerPhone: phone,
    city: 'Rabat',
    firstName: 'Sara',
    lastName: 'Alami',
    email: `${suffix}@example.com`,
    password: 'Correct-horse-1',
    confirmPassword: 'Correct-horse-1',
    acceptTerms: true,
    turnstileToken: 'widget',
  };
}

function matchesWhere(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, expected]) => {
    const value = row[key];
    if (expected === null) return value == null;
    if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
      const filter = expected as Record<string, unknown>;
      if ('gt' in filter && filter.gt instanceof Date) return value instanceof Date && value.getTime() > filter.gt.getTime();
      if ('lte' in filter && filter.lte instanceof Date) return value instanceof Date && value.getTime() <= filter.lte.getTime();
      if ('lt' in filter && typeof filter.lt === 'number') return typeof value === 'number' && value < filter.lt;
      if ('not' in filter) return filter.not === null ? value != null : value !== filter.not;
      return false;
    }
    return value === expected;
  });
}

function applyUpdate(row: Record<string, unknown>, data: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && 'increment' in value) {
      row[key] = Number(row[key] ?? 0) + Number((value as { increment: number }).increment);
    } else {
      row[key] = value;
    }
  }
}

function harness(port: number) {
  const intents: Row[] = [];
  let sequence = 0;
  const tx = {
    user: { findFirst: async () => null },
    center: { findFirst: async () => null },
    $queryRaw: async () => [],
    centerRegistrationIntent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const open = intents.filter((row) => row.usedAt == null);
        if (open.some((row) => row.adminEmail === data.adminEmail || row.centerEmail === data.centerEmail || row.centerPhone === data.centerPhone)) {
          const error = new Error('unique') as Error & { code?: string };
          error.code = 'P2002';
          throw error;
        }
        sequence += 1;
        const id = `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
        const row = {
          usedAt: null,
          attemptCount: 0,
          nextAttemptAt: new Date(),
          lastError: null,
          ciphertext: null,
          nonce: null,
          messageId: null,
          deliveryStatus: 'PENDING',
          createdAt: new Date(),
          ...data,
          id,
        } as unknown as Row;
        intents.push(row);
        return { id };
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = intents.find((item) => item.id === where.id);
        if (!row) throw new Error('missing intent');
        applyUpdate(row, data);
        return { ...row };
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const matches = intents.filter((row) => matchesWhere(row, where));
        for (const row of matches) applyUpdate(row, data);
        return { count: matches.length };
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const row = intents.find((item) => matchesWhere(item, where));
        return row ? { ...row } : null;
      },
      findMany: async ({ where }: { where: Record<string, unknown> }) => (
        intents.filter((row) => matchesWhere(row, where)).map((row) => ({ ...row }))
      ),
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        const matches = intents.filter((row) => matchesWhere(row, where));
        for (const row of matches) intents.splice(intents.indexOf(row), 1);
        return { count: matches.length };
      },
    },
  };
  const prisma = { withPlatformAccess: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx) };
  const service = new CentersService(prisma as never, { hash: async () => 'hash' } as never, config({
    REGISTRATION_TIMING_FLOOR_MS: 0,
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: port,
    SMTP_FROM: 'noreply@example.com',
    SMTP_SECURE: 'plain',
    EMAIL_VERIFICATION_ORIGIN: 'http://127.0.0.1:3000',
    PASSWORD_RESET_ORIGIN: 'http://localhost:3000',
    INVITATION_DELIVERY_KEY: Buffer.alloc(32, 6).toString('base64'),
  }));
  return { service, intents };
}

type Sink = { port: number; messages: string[]; connections: number; close: () => Promise<void> };

function startSink(delayMs = 0): Promise<Sink> {
  const messages: string[] = [];
  let connections = 0;
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      connections += 1;
      let buffer = '';
      let collecting = false;
      const greet = () => socket.write('220 sink ready\r\n');
      if (delayMs > 0) setTimeout(greet, delayMs);
      else greet();
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let progressed = true;
        while (progressed) {
          progressed = false;
          if (collecting) {
            const end = buffer.indexOf('\r\n.\r\n');
            if (end < 0) return;
            messages.push(buffer.slice(0, end));
            buffer = buffer.slice(end + 5);
            collecting = false;
            socket.write('250 queued\r\n');
            progressed = true;
            continue;
          }
          const end = buffer.indexOf('\r\n');
          if (end < 0) return;
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          progressed = true;
          const command = line.toUpperCase();
          if (command === 'DATA') {
            collecting = true;
            socket.write('354 go\r\n');
          } else if (command === 'QUIT') {
            socket.write('221 bye\r\n');
            socket.end();
          } else socket.write('250 ok\r\n');
        }
      });
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('SMTP sink did not bind'));
        return;
      }
      resolve({
        port: address.port,
        messages,
        get connections() {
          return connections;
        },
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

describe('registration delivery', () => {
  it('returns before slow SMTP and delivers the verification message afterwards', async () => {
    const sink = await startSink(800);
    try {
      const { service, intents } = harness(sink.port);
      const body = registration('new', '+212522000111');
      const started = Date.now();
      const created = await service.register(body);
      const duplicate = await service.register(body);
      const sameCenter = registration('same-center', '+212522000222');
      sameCenter.centerEmail = body.centerEmail;
      const duplicateCenter = await service.register(sameCenter);
      expect(Date.now() - started).toBeLessThan(500);
      expect(created).toEqual({ status: 'accepted' });
      expect(duplicate).toEqual(created);
      expect(duplicateCenter).toEqual(created);
      expect(intents).toHaveLength(1);
      expect(sink.connections).toBe(0);
      expect(intents[0]?.usedAt).toBeNull();
      const deliveryStarted = Date.now();
      const result = await service.processDue(new Date());
      expect(Date.now() - deliveryStarted).toBeGreaterThanOrEqual(700);
      expect(result.sent).toBe(1);
      expect(intents[0]?.deliveryStatus).toBe('SENT');
      expect(intents[0]?.ciphertext).toBeNull();
      expect(intents[0]?.usedAt).toBeNull();
      const message = sink.messages.at(-1) ?? '';
      expect(message).toContain('http://127.0.0.1:3000/register/verify?token=');
      expect(message).not.toContain('http://localhost:3000/register/verify');
    } finally {
      await sink.close();
    }
  }, 20_000);

  it('keeps a failed SMTP delivery unverified and identical to a duplicate response', async () => {
    const sink = await startSink();
    const port = sink.port;
    await sink.close();
    const { service, intents } = harness(port);
    const body = registration('fresh', '+212522000333');
    const started = Date.now();
    const created = await service.register(body);
    const duplicate = await service.register(body);
    const another = await service.register(registration('other', '+212522000444'));
    expect(Date.now() - started).toBeLessThan(500);
    expect(created).toEqual({ status: 'accepted' });
    expect(duplicate).toEqual(created);
    expect(another).toEqual(created);
    expect(intents).toHaveLength(2);
    const result = await service.processDue(new Date());
    expect(result.sent).toBe(0);
    for (const intent of intents) {
      expect(intent.usedAt).toBeNull();
      expect(intent.deliveryStatus).not.toBe('SENT');
      expect(intent.lastError).toMatch(/^(PROVIDER|TIMEOUT)$/);
    }
    let cursor = new Date(Date.now() + 60 * 60 * 1000);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await service.processDue(cursor);
      cursor = new Date(cursor.getTime() + 60 * 60 * 1000);
    }
    expect(intents).toHaveLength(0);
  }, 20_000);
});
