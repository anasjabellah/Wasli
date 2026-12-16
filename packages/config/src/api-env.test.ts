import { describe, expect, it } from 'vitest';
import { loadApiEnv } from './api-env.js';

const strongJwt = 'prod-jwt-7f3c9a1e4b6d8c2a5e7f9b1d3c6a8e4f2b7d';
const strongPin = 'prod-pin-8e2c4a6f1b9d3c7e5a2f8b4d6c1e9a3f7b5d';
const invitationKey = Buffer.alloc(32, 11).toString('base64');
const productionDatabase = 'postgresql://app:correct-horse-battery@db.internal:5432/wasli_prod?sslmode=verify-full';

describe('loadApiEnv', () => {
  it('applies local defaults', () => {
    expect(loadApiEnv({ DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli' })).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3001,
      CORS_ORIGINS: 'http://localhost:3000',
    });
  });

  it('requires the migration database URL', () => {
    expect(() => loadApiEnv({})).toThrow();
  });

  it('keeps the development compose values usable', () => {
    expect(
      loadApiEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://wasli:wasli@postgres:5432/wasli',
        APP_DATABASE_URL: 'postgresql://wasli_app:wasli_app@postgres:5432/wasli',
        APP_DB_PASSWORD: 'wasli_app',
        JWT_ACCESS_SECRET: 'wasli-dev-access-secret-32chars-min',
        PIN_ENCRYPTION_KEY: 'wasli-dev-pin-encryption-key-32ch',
        WASLI_RUNTIME: 'development',
      }).NODE_ENV,
    ).toBe('development');
  });

  it('rejects known development secrets in production without revealing them', () => {
    const secrets = [
      'dev-only-access-secret-change-me!!',
      'wasli-dev-access-secret-32chars-min',
      'placeholder-value-that-is-long-enough',
      'changeme-value-that-is-long-enough!!',
    ];
    for (const secret of secrets) {
      let message = '';
      try {
        loadApiEnv({
          NODE_ENV: 'production',
          DATABASE_URL: productionDatabase,
          JWT_ACCESS_SECRET: secret,
          PIN_ENCRYPTION_KEY: strongPin,
        });
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).toMatch(/insecure JWT_ACCESS_SECRET/);
      expect(message).not.toContain(secret);
    }
  });

  it('rejects an empty or omitted production secret without using the development default', () => {
    expect(() =>
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: productionDatabase,
        JWT_ACCESS_SECRET: '',
        PIN_ENCRYPTION_KEY: strongPin,
      }),
    ).toThrow(/insecure JWT_ACCESS_SECRET/);
    try {
      loadApiEnv({ NODE_ENV: 'production', DATABASE_URL: productionDatabase });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).toMatch(/insecure/);
      expect(message).not.toContain('dev-only');
      expect(message).not.toContain('wasli-dev-');
    }
    expect(() =>
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: productionDatabase,
        PIN_ENCRYPTION_KEY: '   ',
      }),
    ).toThrow(/insecure/);
  });

  it('rejects development database credentials and the compose runtime in production', () => {
    expect(() =>
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli',
        JWT_ACCESS_SECRET: strongJwt,
        PIN_ENCRYPTION_KEY: strongPin,
      }),
    ).toThrow(/development database credentials/);
    expect(() =>
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: productionDatabase,
        JWT_ACCESS_SECRET: strongJwt,
        PIN_ENCRYPTION_KEY: strongPin,
        WASLI_RUNTIME: 'development',
      }),
    ).toThrow(/development Compose runtime/);
  });

  it('keeps external delivery off unless a provider is configured', () => {
    expect(loadApiEnv({ DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli' }).NOTIFICATION_DELIVERY).toBe('off');
  });

  it('rejects a production mock transport and an insecure webhook without revealing the token', () => {
    const token = 'placeholder-webhook-token-should-not-leak';
    expect(() =>
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: productionDatabase,
        JWT_ACCESS_SECRET: strongJwt,
        PIN_ENCRYPTION_KEY: strongPin,
        NOTIFICATION_DELIVERY: 'mock',
      }),
    ).toThrow(/mock notification transport/);
    let message = '';
    try {
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: productionDatabase,
        JWT_ACCESS_SECRET: strongJwt,
        PIN_ENCRYPTION_KEY: strongPin,
        NOTIFICATION_DELIVERY: 'webhook',
        NOTIFICATION_WEBHOOK_URL: 'http://messages.internal/wasli',
        NOTIFICATION_WEBHOOK_TOKEN: token,
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/https URL/);
    expect(message).toMatch(/insecure/);
    expect(message).not.toContain(token);
  });

  it('accepts an https webhook with a strong token', () => {
    const token = 'webhook-token-7f3c9a1e4b6d8c2a5e7f9b1d3c6a8e4f';
    expect(
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: productionDatabase,
        JWT_ACCESS_SECRET: strongJwt,
        PIN_ENCRYPTION_KEY: strongPin,
        APP_DATABASE_URL: 'postgresql://app:another-horse-battery@db.internal:5432/wasli_prod?sslmode=verify-full',
        APP_DB_PASSWORD: 'another-horse-battery',
        CORS_ORIGINS: 'https://wasli.example',
        NOTIFICATION_DELIVERY: 'webhook',
        NOTIFICATION_WEBHOOK_URL: 'https://messages.internal/wasli',
        NOTIFICATION_WEBHOOK_TOKEN: token,
        REDIS_URL: 'rediss://cache.internal:6379',
        LOGIN_RATE_LIMIT_HMAC_KEY: 'prod-login-rate-hmac-7f3c9a1e4b6d8c2a5e7f9b1d3c6a',
      }).NOTIFICATION_DELIVERY,
    ).toBe('webhook');
    expect(
      loadApiEnv({
        DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli',
        NOTIFICATION_DELIVERY: 'webhook',
        NOTIFICATION_WEBHOOK_URL: 'https://messages.internal/wasli',
        NOTIFICATION_WEBHOOK_TOKEN: token,
      }).NOTIFICATION_WEBHOOK_TIMEOUT_MS,
    ).toBe(10_000);
  });

  it('rejects a webhook timeout outside the bounded range without echoing the token', () => {
    const token = 'webhook-token-7f3c9a1e4b6d8c2a5e7f9b1d3c6a8e4f';
    expect(() =>
      loadApiEnv({
        DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli',
        NOTIFICATION_DELIVERY: 'webhook',
        NOTIFICATION_WEBHOOK_URL: 'https://messages.internal/wasli',
        NOTIFICATION_WEBHOOK_TOKEN: token,
        NOTIFICATION_WEBHOOK_TIMEOUT_MS: 50,
      }),
    ).toThrow(/1000/);
  });

  it('keeps invitation setup-token handoff off unless a non-production process asks for it', () => {
    const database = 'postgresql://wasli:wasli@127.0.0.1:55432/wasli';
    expect(loadApiEnv({ DATABASE_URL: database }).INVITATION_SETUP_TOKEN_HANDOFF).toBeUndefined();
    expect(loadApiEnv({
      DATABASE_URL: database,
      INVITATION_SETUP_TOKEN_HANDOFF: 'true',
    }).INVITATION_SETUP_TOKEN_HANDOFF).toBe('true');
    expect(() => loadApiEnv({
      NODE_ENV: 'production',
      DATABASE_URL: productionDatabase,
      APP_DATABASE_URL: 'postgresql://app:another-horse-battery@db.internal:5432/wasli_prod?sslmode=verify-full',
      APP_DB_PASSWORD: 'another-horse-battery',
      JWT_ACCESS_SECRET: strongJwt,
      PIN_ENCRYPTION_KEY: strongPin,
      CORS_ORIGINS: 'https://wasli.example',
      INVITATION_SETUP_TOKEN_HANDOFF: 'true',
    })).toThrow(/setup tokens/);
  });

  it('accepts strong production secrets', () => {
    expect(
      loadApiEnv({
        NODE_ENV: 'production',
        DATABASE_URL: productionDatabase,
        APP_DATABASE_URL: 'postgresql://app:another-horse-battery@db.internal:5432/wasli_prod?sslmode=verify-full',
        APP_DB_PASSWORD: 'another-horse-battery',
        JWT_ACCESS_SECRET: strongJwt,
        PIN_ENCRYPTION_KEY: strongPin,
        CORS_ORIGINS: 'https://wasli.example',
        REDIS_URL: 'rediss://cache.internal:6379',
        LOGIN_RATE_LIMIT_HMAC_KEY: 'prod-login-rate-hmac-7f3c9a1e4b6d8c2a5e7f9b1d3c6a',
      }),
    ).toMatchObject({
      APP_ENV: 'production',
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: strongJwt,
      PIN_ENCRYPTION_KEY: strongPin,
      REDIS_URL: 'rediss://cache.internal:6379',
    });
  });

  it('accepts a local password-reset origin and rejects an open http origin', () => {
    const database = 'postgresql://wasli:wasli@127.0.0.1:55432/wasli';
    expect(loadApiEnv({
      DATABASE_URL: database,
      SMTP_HOST: '127.0.0.1',
      SMTP_FROM: 'noreply@example.com',
      PASSWORD_RESET_ORIGIN: 'http://localhost:3000',
      SMTP_SECURE: 'plain',
      INVITATION_DELIVERY_KEY: invitationKey,
    }).PASSWORD_RESET_ORIGIN).toBe('http://localhost:3000');
    expect(() => loadApiEnv({
      DATABASE_URL: database,
      SMTP_HOST: '127.0.0.1',
      SMTP_FROM: 'noreply@example.com',
      PASSWORD_RESET_ORIGIN: 'http://localhost:3000',
      SMTP_SECURE: 'plain',
    })).toThrow(/INVITATION_DELIVERY_KEY is required/);
    expect(() => loadApiEnv({
      DATABASE_URL: database,
      SMTP_HOST: '127.0.0.1',
      SMTP_FROM: 'noreply@example.com',
      PASSWORD_RESET_ORIGIN: 'http://localhost:3000',
      SMTP_SECURE: 'plain',
      INVITATION_DELIVERY_KEY: 'dev-only-access-secret-change-me!!',
    })).toThrow(/dedicated key/);
    expect(() => loadApiEnv({
      DATABASE_URL: database,
      INVITATION_DELIVERY_KEY: 'not-a-key',
    })).toThrow(/32 bytes/);
    expect(loadApiEnv({ DATABASE_URL: database }).INVITATION_DELIVERY_KEY).toBeUndefined();
    expect(() => loadApiEnv({
      DATABASE_URL: database,
      SMTP_HOST: 'smtp.example.com',
      SMTP_FROM: 'noreply@example.com',
      PASSWORD_RESET_ORIGIN: 'http://evil.example',
      INVITATION_DELIVERY_KEY: invitationKey,
    })).toThrow(/PASSWORD_RESET_ORIGIN must be https/);
    expect(() => loadApiEnv({
      DATABASE_URL: database,
      SMTP_HOST: 'smtp.example.com',
      SMTP_FROM: 'noreply@example.com',
      PASSWORD_RESET_ORIGIN: 'https://wasli.example/reset-password',
    })).toThrow(/without a path/);
  });

  it('validates email verification and password reset origins independently', () => {
    const database = 'postgresql://wasli:wasli@127.0.0.1:55432/wasli';
    const loaded = loadApiEnv({
      DATABASE_URL: database,
      SMTP_HOST: '127.0.0.1',
      SMTP_FROM: 'noreply@example.com',
      SMTP_SECURE: 'plain',
      INVITATION_DELIVERY_KEY: invitationKey,
      EMAIL_VERIFICATION_ORIGIN: 'http://127.0.0.1:3000',
    });
    expect(loaded.EMAIL_VERIFICATION_ORIGIN).toBe('http://127.0.0.1:3000');
    expect(loaded.PASSWORD_RESET_ORIGIN).toBeUndefined();
    expect(() => loadApiEnv({
      DATABASE_URL: database,
      EMAIL_VERIFICATION_ORIGIN: 'http://evil.example',
      PASSWORD_RESET_ORIGIN: 'http://localhost:3000',
    })).toThrow(/EMAIL_VERIFICATION_ORIGIN must be https/);
    expect(() => loadApiEnv({
      NODE_ENV: 'production',
      DATABASE_URL: productionDatabase,
      APP_DATABASE_URL: 'postgresql://app:another-horse-battery@db.internal:5432/wasli_prod?sslmode=verify-full',
      APP_DB_PASSWORD: 'another-horse-battery',
      JWT_ACCESS_SECRET: strongJwt,
      PIN_ENCRYPTION_KEY: strongPin,
      LOGIN_RATE_LIMIT_STORE: 'memory',
      REDIS_URL: 'rediss://cache.internal:6379',
      LOGIN_RATE_LIMIT_HMAC_KEY: 'prod-login-rate-hmac-7f3c9a1e4b6d8c2a5e7f9b1d3c6a',
    })).toThrow(/must be redis/);
  });

  it('accepts staging as its own environment and keeps the two mail origins independent', () => {
    const loaded = loadApiEnv(stagingEnv());
    expect(loaded.APP_ENV).toBe('staging');
    expect(loaded.NODE_ENV).toBe('production');
    expect(loaded.EMAIL_VERIFICATION_ORIGIN).toBe('https://app.staging.example');
    expect(loaded.PASSWORD_RESET_ORIGIN).toBe('https://reset.staging.example');
    expect(loaded.EMAIL_VERIFICATION_ORIGIN).not.toBe(loaded.PASSWORD_RESET_ORIGIN);
  });

  it('rejects contradictory environment combinations', () => {
    expect(() => loadApiEnv(stagingEnv({ NODE_ENV: 'development' }))).toThrow(/APP_ENV=staging requires NODE_ENV=production/);
    expect(() => loadApiEnv({
      APP_ENV: 'production',
      NODE_ENV: 'development',
      DATABASE_URL: productionDatabase,
    })).toThrow(/APP_ENV=production requires NODE_ENV=production/);
    expect(() => loadApiEnv({
      APP_ENV: 'development',
      NODE_ENV: 'production',
      DATABASE_URL: productionDatabase,
    })).toThrow(/APP_ENV=development requires NODE_ENV=development/);
  });

  it('rejects a staging database that is missing, ambiguous, local, or production', () => {
    const missingApp = stagingEnv();
    delete missingApp.APP_DATABASE_URL;
    expect(() => loadApiEnv(missingApp)).toThrow(/APP_DATABASE_URL is required/);
    for (const name of ['wasli', 'wasli_qa']) {
      expect(() => loadApiEnv(stagingEnv({
        DATABASE_URL: `postgresql://migrate:correct-horse-battery@db.internal:5432/${name}`,
        APP_DATABASE_URL: `postgresql://app:another-horse-battery@db.internal:5432/${name}`,
      }))).toThrow(new RegExp(`cannot use database ${name}`));
    }
    expect(() => loadApiEnv(stagingEnv({
      DATABASE_URL: 'postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_prod',
      APP_DATABASE_URL: 'postgresql://app:another-horse-battery@db.internal:5432/wasli_prod?sslmode=verify-full',
    }))).toThrow(/dedicated staging database/);
    let message = '';
    try {
      loadApiEnv(stagingEnv({ DATABASE_URL: 'not-a-url' }));
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/must identify one database/);
    expect(message).not.toContain('correct-horse-battery');
    expect(() => loadApiEnv(stagingEnv({
      APP_DATABASE_URL: 'postgresql://app:another-horse-battery@other.internal:5432/wasli_staging',
    }))).toThrow(/same database/);
  });

  it('rejects staging Redis memory, a missing URL, a remote plaintext URL, and a placeholder key', () => {
    expect(() => loadApiEnv(stagingEnv({ LOGIN_RATE_LIMIT_STORE: 'memory' }))).toThrow(/must be redis/);
    const missingRedis = stagingEnv();
    delete missingRedis.REDIS_URL;
    expect(() => loadApiEnv(missingRedis)).toThrow(/REDIS_URL is required/);
    expect(() => loadApiEnv(stagingEnv({ REDIS_URL: 'redis://cache.internal:6379' }))).toThrow(/rediss:\/\//);
    expect(loadApiEnv(stagingEnv({ REDIS_URL: 'redis://127.0.0.1:6379' })).REDIS_URL).toBe('redis://127.0.0.1:6379');
    expect(() => loadApiEnv(stagingEnv({
      LOGIN_RATE_LIMIT_HMAC_KEY: 'placeholder-value-that-is-long-enough',
    }))).toThrow(/LOGIN_RATE_LIMIT_HMAC_KEY is missing or insecure/);
  });

  it('rejects staging Turnstile loopback, non-https origins, and production origins', () => {
    expect(() => loadApiEnv(stagingEnv({ TURNSTILE_ALLOWED_HOSTNAMES: 'localhost' }))).toThrow(/cannot include localhost/);
    expect(() => loadApiEnv(stagingEnv({
      EMAIL_VERIFICATION_ORIGIN: 'http://app.staging.example',
    }))).toThrow(/EMAIL_VERIFICATION_ORIGIN must be https/);
    expect(() => loadApiEnv(stagingEnv({
      PASSWORD_RESET_ORIGIN: 'https://app.prod.example',
    }))).toThrow(/PASSWORD_RESET_ORIGIN must be an https staging origin/);
  });

  it('requires staging SMTP settings and does not let one origin satisfy the other', () => {
    const missingHost = stagingEnv();
    delete missingHost.SMTP_HOST;
    expect(() => loadApiEnv(missingHost)).toThrow(/SMTP_HOST is required in staging/);
    const missingReset = stagingEnv();
    delete missingReset.PASSWORD_RESET_ORIGIN;
    expect(() => loadApiEnv(missingReset)).toThrow(/PASSWORD_RESET_ORIGIN is required/);
    const missingVerification = stagingEnv();
    delete missingVerification.EMAIL_VERIFICATION_ORIGIN;
    expect(() => loadApiEnv(missingVerification)).toThrow(/EMAIL_VERIFICATION_ORIGIN is required/);
    expect(loadApiEnv(stagingEnv()).EMAIL_VERIFICATION_ORIGIN).toBe('https://app.staging.example');
  });
});

function stagingEnv(overrides: Record<string, string | undefined> = {}): Record<string, string> {
  const values: Record<string, string> = {
    APP_ENV: 'staging',
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full',
    APP_DATABASE_URL: 'postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full',
    APP_DB_PASSWORD: 'another-horse-battery',
    CORS_ORIGINS: 'https://app.staging.example',
    JWT_ACCESS_SECRET: strongJwt,
    PIN_ENCRYPTION_KEY: strongPin,
    LOGIN_RATE_LIMIT_STORE: 'redis',
    REDIS_URL: 'rediss://cache.internal:6379',
    LOGIN_RATE_LIMIT_HMAC_KEY: 'staging-login-rate-hmac-7f3c9a1e4b6d8c2a5e7f9b',
    SMTP_HOST: 'smtp.staging.internal',
    SMTP_PORT: '587',
    SMTP_USER: 'mailer',
    SMTP_PASSWORD: 'staging-smtp-7f3c9a1e4b6d8c2a5e7f9b1d3c6a',
    SMTP_FROM: 'noreply@staging.example',
    EMAIL_VERIFICATION_ORIGIN: 'https://app.staging.example',
    PASSWORD_RESET_ORIGIN: 'https://reset.staging.example',
    INVITATION_DELIVERY_KEY: invitationKey,
    TURNSTILE_SECRET_KEY: 'turnstile-staging-7f3c9a1e4b6d8c2a5e7f9b1d',
    TURNSTILE_ALLOWED_HOSTNAMES: 'app.staging.example,reset.staging.example',
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete values[key];
    else values[key] = value;
  }
  return values;
}
