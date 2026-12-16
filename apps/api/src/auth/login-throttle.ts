import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac } from 'node:crypto';
import { FailingRateLimitStore, MemoryRateLimitStore, type RateLimitStore } from './rate-limit-store.js';
import { RedisRateLimitStore } from './redis-rate-limit-store.js';

const DEV_HMAC_KEY = 'dev-login-rate-limit-hmac-key-32b';

export type LoginLimitOptions = {
  hmacKey: string;
  ipLimit: number;
  ipWindowMs: number;
  pairDelayAfter: number;
  pairDelayMs: number;
  pairLimit: number;
  pairWindowMs: number;
  pairBlockMs: number;
  globalLimit: number;
  globalWindowMs: number;
  globalDelayMs: number;
};

const LIMITED = {
  code: 'LOGIN_LIMITED',
  message: 'Trop de tentatives. Réessayez dans quelques minutes.',
};

export class LoginGuard {
  constructor(
    private readonly store: RateLimitStore,
    private readonly options: LoginLimitOptions,
    private readonly wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  static fromConfig(config: ConfigService): LoginGuard {
    const hmacKey = config.get<string>('LOGIN_RATE_LIMIT_HMAC_KEY') ?? (strictRateLimitRuntime(config) ? '' : DEV_HMAC_KEY);
    return new LoginGuard(openRateLimitStore(config), optionsFrom(config, hmacKey));
  }

  static development(): LoginGuard {
    return new LoginGuard(new MemoryRateLimitStore(), {
      hmacKey: DEV_HMAC_KEY,
      ipLimit: 60,
      ipWindowMs: 60_000,
      pairDelayAfter: 5,
      pairDelayMs: 300,
      pairLimit: 12,
      pairWindowMs: 900_000,
      pairBlockMs: 120_000,
      globalLimit: 500,
      globalWindowMs: 60_000,
      globalDelayMs: 400,
    });
  }

  async assertAllowed(identifier: string, ip: string | undefined): Promise<void> {
    const address = ip?.trim() || 'missing';
    try {
      const ipCount = await this.store.increment(ipKey(address), this.options.ipWindowMs);
      const blocked = await this.store.has(blockKey(this.pair(identifier, address)));
      if (ipCount > this.options.ipLimit) throw limited(Math.ceil(this.options.ipWindowMs / 1000));
      if (blocked) throw limited(Math.ceil(this.options.pairBlockMs / 1000));
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw unavailable();
    }
  }

  async fail(identifier: string, ip: string | undefined): Promise<void> {
    const address = ip?.trim() || 'missing';
    try {
      const pair = this.pair(identifier, address);
      const count = await this.store.increment(`rl:v1:pair:${pair}`, this.options.pairWindowMs);
      const global = await this.store.increment('rl:v1:global:login', this.options.globalWindowMs);
      if (count >= this.options.pairLimit) await this.store.put(blockKey(pair), this.options.pairBlockMs);
      const steps = Math.min(Math.max(count - this.options.pairDelayAfter, 0), 5);
      const delay = Math.min(steps * this.options.pairDelayMs + (global > this.options.globalLimit ? this.options.globalDelayMs : 0), 2_000);
      if (delay > 0) await this.wait(delay);
      if (count >= this.options.pairLimit) throw limited(Math.ceil(this.options.pairBlockMs / 1000));
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw unavailable();
    }
  }

  async succeed(identifier: string, ip: string | undefined): Promise<void> {
    const address = ip?.trim() || 'missing';
    const pair = this.pair(identifier, address);
    try {
      await this.store.delete(`rl:v1:pair:${pair}`);
      await this.store.delete(blockKey(pair));
    } catch {
      throw unavailable();
    }
  }

  private pair(identifier: string, ip: string): string {
    return createHmac('sha256', this.options.hmacKey)
      .update(identifier.trim().toLowerCase().replace(/\s+/g, ''))
      .update('\0')
      .update(ip)
      .digest('hex');
  }
}

export function strictRateLimitRuntime(config: { get: (key: string) => unknown }): boolean {
  const appEnv = config.get('APP_ENV');
  return appEnv === 'staging' || appEnv === 'production' || config.get('NODE_ENV') === 'production';
}

export function openRateLimitStore(config: ConfigService): RateLimitStore {
  const strict = strictRateLimitRuntime(config);
  const selected = config.get<string>('LOGIN_RATE_LIMIT_STORE') ?? (strict ? 'redis' : 'memory');
  if (strict && (selected !== 'redis' || !config.get<string>('LOGIN_RATE_LIMIT_HMAC_KEY') || !config.get<string>('REDIS_URL'))) {
    return new FailingRateLimitStore();
  }
  if (selected === 'redis') return new RedisRateLimitStore(config.get<string>('REDIS_URL') ?? '');
  return new MemoryRateLimitStore();
}

function ipKey(ip: string): string {
  return `rl:v1:ip:${createHash('sha256').update(ip).digest('hex')}`;
}

function blockKey(pair: string): string {
  return `rl:v1:block:${pair}`;
}

function limited(retryAfterSeconds: number): HttpException {
  return new HttpException({ ...LIMITED, retryAfterSeconds }, 429);
}

function unavailable(): ServiceUnavailableException {
  return new ServiceUnavailableException({
    code: 'RATE_LIMIT_UNAVAILABLE',
    message: 'La connexion est momentanément indisponible.',
  });
}

function optionsFrom(config: ConfigService, hmacKey: string): LoginLimitOptions {
  return {
    hmacKey,
    ipLimit: numberOr(config.get('LOGIN_IP_LIMIT'), 60),
    ipWindowMs: numberOr(config.get('LOGIN_IP_WINDOW_SECONDS'), 60) * 1000,
    pairDelayAfter: numberOr(config.get('LOGIN_PAIR_DELAY_AFTER'), 5),
    pairDelayMs: numberOr(config.get('LOGIN_PAIR_DELAY_MS'), 300),
    pairLimit: numberOr(config.get('LOGIN_PAIR_LIMIT'), 12),
    pairWindowMs: numberOr(config.get('LOGIN_PAIR_WINDOW_SECONDS'), 900) * 1000,
    pairBlockMs: numberOr(config.get('LOGIN_PAIR_BLOCK_SECONDS'), 120) * 1000,
    globalLimit: numberOr(config.get('LOGIN_GLOBAL_LIMIT'), 500),
    globalWindowMs: numberOr(config.get('LOGIN_GLOBAL_WINDOW_SECONDS'), 60) * 1000,
    globalDelayMs: numberOr(config.get('LOGIN_GLOBAL_DELAY_MS'), 400),
  };
}

function numberOr(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
