import { connect as connectTcp, type Socket } from 'node:net';
import { connect as connectTls } from 'node:tls';
import { parseRedisEndpoint, type RedisEndpoint } from '@wasli/config';
import type { RateLimitStore } from './rate-limit-store.js';

export function redisConnectionTarget(redisUrl: string): RedisEndpoint {
  return parseRedisEndpoint(redisUrl);
}

const INCREMENT_SCRIPT = "local current = redis.call('INCR', KEYS[1])\nif current == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end\nreturn current";

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

export class RedisRateLimitStore implements RateLimitStore {
  private socket: Socket | null = null;
  private buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  private readonly pending: Pending[] = [];
  private chain: Promise<unknown> = Promise.resolve();
  private connecting: Promise<void> | null = null;

  constructor(private readonly redisUrl: string) {}

  increment(key: string, ttlMs: number): Promise<number> {
    return this.enqueue(async () => {
      const value = await this.raw(['EVAL', INCREMENT_SCRIPT, '1', key, String(Math.max(1, Math.floor(ttlMs)))]);
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('RATE_LIMIT_STORE');
      return value;
    });
  }

  put(key: string, ttlMs: number): Promise<void> {
    return this.enqueue(async () => {
      const value = await this.raw(['SET', key, '1', 'PX', String(Math.max(1, Math.floor(ttlMs)))]);
      if (value !== 'OK') throw new Error('RATE_LIMIT_STORE');
    });
  }

  has(key: string): Promise<boolean> {
    return this.enqueue(async () => {
      const value = await this.raw(['EXISTS', key]);
      return value === 1;
    });
  }

  delete(key: string): Promise<void> {
    return this.enqueue(async () => {
      await this.raw(['DEL', key]);
    });
  }

  ping(): Promise<void> {
    return this.enqueue(async () => {
      const value = await this.raw(['PING']);
      if (value !== 'PONG') throw new Error('RATE_LIMIT_STORE');
    });
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    this.connecting = null;
    socket?.destroy();
    this.rejectAll();
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.chain.then(operation, operation);
    this.chain = run.then(() => undefined, () => undefined);
    return run;
  }

  private async raw(parts: string[]): Promise<unknown> {
    await this.connect();
    return this.send(parts);
  }

  private send(parts: string[]): Promise<unknown> {
    const socket = this.socket;
    if (!socket || socket.destroyed) return Promise.reject(new Error('RATE_LIMIT_STORE'));
    const response = new Promise((resolve, reject) => {
      this.pending.push({ resolve, reject });
    });
    const timer = setTimeout(() => {
      this.fail(new Error('RATE_LIMIT_STORE'));
    }, 2_000);
    socket.write(encode(parts));
    return response.finally(() => clearTimeout(timer));
  }

  private async connect(): Promise<Socket> {
    if (this.socket && !this.socket.destroyed) return this.socket;
    if (!this.connecting) {
      this.connecting = this.open().finally(() => {
        this.connecting = null;
      });
    }
    await this.connecting;
    if (!this.socket) throw new Error('RATE_LIMIT_STORE');
    return this.socket;
  }

  private async open(): Promise<void> {
    let endpoint: RedisEndpoint;
    let url: URL;
    try {
      endpoint = redisConnectionTarget(this.redisUrl);
      url = new URL(this.redisUrl);
    } catch {
      throw new Error('RATE_LIMIT_STORE');
    }
    const socket = endpoint.tls
      ? connectTls({ host: endpoint.host, port: endpoint.port, servername: endpoint.host })
      : connectTcp({ host: endpoint.host, port: endpoint.port });
    this.socket = socket;
    socket.on('data', (chunk: Buffer) => this.onData(chunk));
    socket.on('error', () => this.fail(new Error('RATE_LIMIT_STORE')));
    socket.on('close', () => {
      if (this.socket === socket) this.socket = null;
      this.rejectAll();
    });
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('error', () => reject(new Error('RATE_LIMIT_STORE')));
    });
    if (url.password) {
      const password = decodeURIComponent(url.password);
      const username = decodeURIComponent(url.username);
      const reply = username
        ? await this.send(['AUTH', username, password])
        : await this.send(['AUTH', password]);
      if (reply !== 'OK') throw new Error('RATE_LIMIT_STORE');
    }
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    try {
      while (this.pending.length > 0) {
        const parsed = readValue(this.buffer);
        if (!parsed) return;
        this.buffer = parsed.rest;
        const pending = this.pending.shift();
        pending?.resolve(parsed.value);
      }
    } catch {
      this.fail(new Error('RATE_LIMIT_STORE'));
    }
  }

  private fail(error: Error): void {
    this.socket?.destroy();
    this.socket = null;
    this.connecting = null;
    this.buffer = Buffer.alloc(0);
    this.rejectAll(error);
  }

  private rejectAll(error = new Error('RATE_LIMIT_STORE')): void {
    const pending = this.pending.splice(0);
    for (const item of pending) item.reject(error);
  }
}

function encode(parts: string[]): Buffer {
  const buffers = [Buffer.from(`*${parts.length}\r\n`)];
  for (const part of parts) {
    const value = Buffer.from(part);
    buffers.push(Buffer.from(`$${value.length}\r\n`), value, Buffer.from('\r\n'));
  }
  return Buffer.concat(buffers);
}

function readValue(buffer: Buffer<ArrayBufferLike>): { value: unknown; rest: Buffer<ArrayBufferLike> } | null {
  if (buffer.length === 0) return null;
  const kind = String.fromCharCode(buffer[0] ?? 0);
  const lineEnd = buffer.indexOf('\r\n');
  if (lineEnd < 0) return null;
  const line = buffer.subarray(1, lineEnd).toString('utf8');
  const rest = buffer.subarray(lineEnd + 2);
  if (kind === '+') return { value: line, rest };
  if (kind === '-') throw new Error('RATE_LIMIT_STORE');
  if (kind === ':') return { value: Number(line), rest };
  if (kind === '$') {
    const length = Number(line);
    if (!Number.isInteger(length)) throw new Error('RATE_LIMIT_STORE');
    if (length < 0) return { value: null, rest };
    if (rest.length < length + 2) return null;
    return { value: rest.subarray(0, length).toString('utf8'), rest: rest.subarray(length + 2) };
  }
  throw new Error('RATE_LIMIT_STORE');
}
