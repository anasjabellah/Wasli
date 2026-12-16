import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { openRateLimitStore, strictRateLimitRuntime } from '../auth/login-throttle.js';
import { MemoryRateLimitStore, type RateLimitStore } from '../auth/rate-limit-store.js';

const DEV_HMAC_KEY = 'dev-login-rate-limit-hmac-key-32b';
const windowMs = 60 * 60 * 1000;
const attemptLimit = 3;

export class ResendLimiter {
  constructor(
    private readonly store: RateLimitStore,
    private readonly hmacKey: string,
  ) {}

  static fromConfig(config: ConfigService): ResendLimiter {
    const hmacKey = config.get<string>('LOGIN_RATE_LIMIT_HMAC_KEY') ?? (strictRateLimitRuntime(config) ? '' : DEV_HMAC_KEY);
    return new ResendLimiter(openRateLimitStore(config), hmacKey);
  }

  static development(): ResendLimiter {
    return new ResendLimiter(new MemoryRateLimitStore(), DEV_HMAC_KEY);
  }

  async consume(email: string): Promise<'allowed' | 'limited'> {
    const key = `rl:v1:resend:${createHmac('sha256', this.hmacKey).update(normalize(email)).digest('hex')}`;
    try {
      const count = await this.store.increment(key, windowMs);
      return count > attemptLimit ? 'limited' : 'allowed';
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException({
        code: 'RATE_LIMIT_UNAVAILABLE',
        message: 'Le service est momentanément indisponible.',
      });
    }
  }
}

function normalize(email: string): string {
  return email.trim().toLowerCase().replace(/\s+/g, '');
}
