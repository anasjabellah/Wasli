import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { LoginGuard, type LoginLimitOptions } from './login-throttle.js';
import { FailingRateLimitStore, MemoryRateLimitStore } from './rate-limit-store.js';
import { RedisRateLimitStore } from './redis-rate-limit-store.js';

const options: LoginLimitOptions = {
  hmacKey: 'test-login-rate-limit-hmac-key-32',
  ipLimit: 4,
  ipWindowMs: 60_000,
  pairDelayAfter: 2,
  pairDelayMs: 100,
  pairLimit: 4,
  pairWindowMs: 900_000,
  pairBlockMs: 120_000,
  globalLimit: 3,
  globalWindowMs: 60_000,
  globalDelayMs: 250,
};

function guard(store: MemoryRateLimitStore, wait: (ms: number) => Promise<void> = async () => undefined) {
  return new LoginGuard(store, options, wait);
}

describe('distributed login limits', () => {
  it('shares counters across two guards and does not lock the identifier from another address', async () => {
    const store = new MemoryRateLimitStore(() => 0);
    const first = guard(store);
    const second = guard(store);
    for (let attempt = 0; attempt < 3; attempt += 1) await first.fail('Parent@Example.com', '10.0.0.8');
    await expect(second.assertAllowed('parent@example.com', '10.0.0.8')).resolves.toBeUndefined();
    await expect(second.fail('parent@example.com', '10.0.0.8')).rejects.toBeInstanceOf(HttpException);
    await expect(first.assertAllowed('parent@example.com', '10.1.0.9')).resolves.toBeUndefined();
    await expect(second.assertAllowed('other@example.com', '10.2.0.1')).resolves.toBeUndefined();
  });

  it('throttles one address, delays a global burst, and clears the pair after success', async () => {
    let clock = 0;
    const waits: number[] = [];
    const store = new MemoryRateLimitStore(() => clock);
    const limits = guard(store, async (ms) => {
      waits.push(ms);
    });
    await limits.fail('one@example.com', '10.0.0.1');
    await limits.fail('two@example.com', '10.0.0.2');
    await limits.fail('three@example.com', '10.0.0.3');
    expect(waits).toEqual([]);
    await limits.fail('four@example.com', '10.0.0.4');
    expect(waits).toEqual([250]);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      await limits.assertAllowed(`user-${attempt}@example.com`, '10.9.0.1').catch(() => undefined);
    }
    await expect(limits.assertAllowed('fifth@example.com', '10.9.0.1')).rejects.toMatchObject({
      response: { code: 'LOGIN_LIMITED', retryAfterSeconds: 60 },
    });
    await limits.succeed('one@example.com', '10.0.0.1');
    clock += 120_000 + 1;
    await expect(limits.assertAllowed('parent@example.com', '10.0.0.8')).resolves.toBeUndefined();
  });

  it('expires a temporary pair restriction and then accepts the next attempt', async () => {
    let clock = 0;
    const store = new MemoryRateLimitStore(() => clock);
    const limits = guard(store);
    for (let attempt = 0; attempt < 3; attempt += 1) await limits.fail('parent@example.com', '10.0.0.8');
    await expect(limits.fail('parent@example.com', '10.0.0.8')).rejects.toBeInstanceOf(HttpException);
    await expect(limits.assertAllowed('parent@example.com', '10.0.0.8')).rejects.toBeInstanceOf(HttpException);
    clock += 120_000 + 1;
    await expect(limits.assertAllowed('parent@example.com', '10.0.0.8')).resolves.toBeUndefined();
    await limits.succeed('parent@example.com', '10.0.0.8');
    await expect(limits.assertAllowed('parent@example.com', '10.0.0.8')).resolves.toBeUndefined();
  });

  it('keeps increments atomic and stores no plaintext identifier or address', async () => {
    const store = new MemoryRateLimitStore(() => 0);
    const values = await Promise.all(Array.from({ length: 20 }, () => store.increment('rl:v1:pair:test', 10_000)));
    expect([...values].sort((left, right) => left - right)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
    const limits = guard(store);
    await limits.fail('Parent@Example.com', '10.1.2.3');
    const saved = store.keys().join(' ');
    expect(saved).not.toContain('parent@');
    expect(saved).not.toContain('example.com');
    expect(saved).not.toContain('10.1.2.3');
    expect(saved).toContain('rl:v1:pair:');
  });

  it('fails closed when the shared store is unavailable', async () => {
    const limits = new LoginGuard(new FailingRateLimitStore(), options, async () => undefined);
    await expect(limits.assertAllowed('parent@example.com', '10.0.0.8')).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(limits.assertAllowed('parent@example.com', '10.0.0.8')).rejects.toMatchObject({
      response: { code: 'RATE_LIMIT_UNAVAILABLE' },
    });
  });
});

describe('redis login counters', () => {
  it('shares an atomic counter between two clients of the same store', async () => {
    const counts = new Map<string, number>();
    const server = net.createServer((socket) => {
      let buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        while (true) {
          const parsed = readCommand(buffer);
          if (!parsed) return;
          buffer = parsed.rest;
          const command = parsed.parts[0]?.toUpperCase();
          if (command === 'EVAL') {
            const key = parsed.parts[3] ?? '';
            const next = (counts.get(key) ?? 0) + 1;
            counts.set(key, next);
            socket.write(`:${next}\r\n`);
          } else if (command === 'DEL') {
            counts.delete(parsed.parts[1] ?? '');
            socket.write(':1\r\n');
          } else socket.write('-ERR\r\n');
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Redis test server did not bind');
    const first = new RedisRateLimitStore(`redis://127.0.0.1:${address.port}`);
    const second = new RedisRateLimitStore(`redis://127.0.0.1:${address.port}`);
    try {
      const values = await Promise.all([
        first.increment('rl:v1:pair:shared', 1_000),
        second.increment('rl:v1:pair:shared', 1_000),
      ]);
      expect([...values].sort((left, right) => left - right)).toEqual([1, 2]);
      await first.delete('rl:v1:pair:shared');
      expect(counts.has('rl:v1:pair:shared')).toBe(false);
    } finally {
      first.close();
      second.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

function readCommand(buffer: Buffer<ArrayBufferLike>): { parts: string[]; rest: Buffer<ArrayBufferLike> } | null {
  if (buffer.length < 4 || String.fromCharCode(buffer[0] ?? 0) !== '*') return null;
  const lineEnd = buffer.indexOf('\r\n');
  if (lineEnd < 0) return null;
  const count = Number(buffer.subarray(1, lineEnd).toString('utf8'));
  let rest = buffer.subarray(lineEnd + 2);
  const parts: string[] = [];
  for (let index = 0; index < count; index += 1) {
    if (rest.length < 4 || String.fromCharCode(rest[0] ?? 0) !== '$') return null;
    const sizeEnd = rest.indexOf('\r\n');
    if (sizeEnd < 0) return null;
    const size = Number(rest.subarray(1, sizeEnd).toString('utf8'));
    const start = sizeEnd + 2;
    if (rest.length < start + size + 2) return null;
    parts.push(rest.subarray(start, start + size).toString('utf8'));
    rest = rest.subarray(start + size + 2);
  }
  return { parts, rest };
}
