import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { integrationConfiguration, type AppEnvironment } from '@wasli/config';
import { RedisRateLimitStore } from '../auth/redis-rate-limit-store.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type LivenessReport = {
  status: 'ok';
  service: 'wasli-api';
  environment: AppEnvironment;
};

export type ReadinessReport = {
  status: 'ok' | 'error';
  service: 'wasli-api';
  database: 'up' | 'down';
  redis: 'up' | 'down' | 'not_required';
  integrations: {
    smtp: 'configured' | 'unconfigured';
    captcha: 'configured' | 'unconfigured';
  };
};

@Injectable()
export class HealthService {
  probeRedis: () => Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.probeRedis = () => probeConfiguredRedis(this.config);
  }

  live(): LivenessReport {
    return {
      status: 'ok',
      service: 'wasli-api',
      environment: this.environment(),
    };
  }

  async ready(): Promise<ReadinessReport> {
    const integrations = integrationConfiguration({
      SMTP_HOST: this.config.get<string>('SMTP_HOST'),
      SMTP_PORT: this.config.get<number>('SMTP_PORT'),
      SMTP_USER: this.config.get<string>('SMTP_USER'),
      SMTP_PASSWORD: this.config.get<string>('SMTP_PASSWORD'),
      SMTP_FROM: this.config.get<string>('SMTP_FROM'),
      EMAIL_VERIFICATION_ORIGIN: this.config.get<string>('EMAIL_VERIFICATION_ORIGIN'),
      PASSWORD_RESET_ORIGIN: this.config.get<string>('PASSWORD_RESET_ORIGIN'),
      INVITATION_DELIVERY_KEY: this.config.get<string>('INVITATION_DELIVERY_KEY'),
      TURNSTILE_SECRET_KEY: this.config.get<string>('TURNSTILE_SECRET_KEY'),
      TURNSTILE_ALLOWED_HOSTNAMES: this.config.get<string>('TURNSTILE_ALLOWED_HOSTNAMES'),
    });
    return readinessReport({
      database: () => this.prisma.ping(),
      redisRequired: this.redisRequired(),
      redis: () => this.probeRedis(),
      smtp: integrations.smtp,
      captcha: integrations.captcha,
    });
  }

  private environment(): AppEnvironment {
    const configured = this.config.get<string>('APP_ENV');
    if (configured === 'staging' || configured === 'production' || configured === 'test' || configured === 'development') {
      return configured;
    }
    return this.config.get<string>('NODE_ENV') === 'production' ? 'production' : this.config.get<string>('NODE_ENV') === 'test' ? 'test' : 'development';
  }

  private redisRequired(): boolean {
    const appEnv = this.config.get<string>('APP_ENV');
    const strict = appEnv === 'staging' || appEnv === 'production' || this.config.get<string>('NODE_ENV') === 'production';
    const selected = this.config.get<string>('LOGIN_RATE_LIMIT_STORE') ?? (strict ? 'redis' : 'memory');
    return selected === 'redis';
  }
}

export async function readinessReport(input: {
  database: () => Promise<void>;
  redisRequired: boolean;
  redis: () => Promise<void>;
  smtp: 'configured' | 'unconfigured';
  captcha: 'configured' | 'unconfigured';
}): Promise<ReadinessReport> {
  let database: 'up' | 'down' = 'up';
  try {
    await input.database();
  } catch {
    database = 'down';
  }
  let redis: ReadinessReport['redis'] = 'not_required';
  if (input.redisRequired) {
    try {
      await input.redis();
      redis = 'up';
    } catch {
      redis = 'down';
    }
  }
  return {
    status: database === 'up' && redis !== 'down' ? 'ok' : 'error',
    service: 'wasli-api',
    database,
    redis,
    integrations: {
      smtp: input.smtp,
      captcha: input.captcha,
    },
  };
}

export function assertReady(report: ReadinessReport): ReadinessReport {
  if (report.status !== 'ok') {
    throw new ServiceUnavailableException(report);
  }
  return report;
}

function probeConfiguredRedis(config: ConfigService): Promise<void> {
  const url = config.get<string>('REDIS_URL');
  if (!url) return Promise.reject(new Error('RATE_LIMIT_STORE'));
  const store = new RedisRateLimitStore(url);
  return store.ping().finally(() => store.close());
}
