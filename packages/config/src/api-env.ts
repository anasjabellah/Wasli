import { z, ZodError } from 'zod';
import {
  assertStrictDatabase,
  corsOriginError,
  isInsecureSecret,
  isLoopbackHost,
  isStrictAppEnvironment,
  originHostname,
  publicOriginError,
  redisUrlError,
  resolveAppEnvironment,
  turnstileHostError,
  usesDevelopmentDatabase,
  type AppEnvironment,
} from './environment.js';

function invitationDeliveryKeyError(value: string | undefined, pin: string, jwt: string, required: boolean, staging = false): string | null {
  if (!value) {
    if (!required) return null;
    return staging ? 'INVITATION_DELIVERY_KEY is required in staging' : 'INVITATION_DELIVERY_KEY is required when SMTP is configured';
  }
  if (value === pin || value === jwt) return 'INVITATION_DELIVERY_KEY must be a dedicated key';
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) return 'INVITATION_DELIVERY_KEY must be 32 bytes of base64';
  return null;
}

const apiEnvSchema = z
  .object({
    APP_ENV: z.enum(['development', 'test', 'staging', 'production']).optional(),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    DATABASE_URL: z.string().min(1),
    APP_DATABASE_URL: z.string().min(1).optional(),
    APP_DB_PASSWORD: z.string().min(1).optional(),
    CORS_ORIGINS: z.string().min(1).default('http://localhost:3000'),
    JWT_ACCESS_SECRET: z.string().min(32).default('dev-only-access-secret-change-me!!'),
    PIN_ENCRYPTION_KEY: z.string().min(32).default('dev-only-pin-encryption-key-change!!'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(3600).default(60 * 60 * 24 * 30),
    WASLI_RUNTIME: z.string().min(1).optional(),
    NOTIFICATION_DELIVERY: z.enum(['off', 'mock', 'webhook']).default('off'),
    NOTIFICATION_WEBHOOK_URL: z.string().min(1).optional(),
    NOTIFICATION_WEBHOOK_TOKEN: z.string().min(1).optional(),
    NOTIFICATION_WEBHOOK_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(30_000).default(10_000),
    GOOGLE_CLIENT_ID: z.string().min(10).max(200).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(10).max(300).optional(),
    GOOGLE_CALLBACK_URL: z
      .string()
      .refine((value) => {
        try {
          return new URL(value).protocol === 'https:';
        } catch {
          return false;
        }
      }, 'GOOGLE_CALLBACK_URL must be an https URL')
      .optional(),
    PASSWORD_RESET_ORIGIN: z.string().trim().min(1).max(200).optional(),
    EMAIL_VERIFICATION_ORIGIN: z.string().trim().min(1).max(200).optional(),
    SMTP_HOST: z.string().trim().min(1).max(253).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    SMTP_SECURE: z.enum(['starttls', 'tls', 'plain']).optional(),
    SMTP_USER: z.string().trim().min(1).max(200).optional(),
    SMTP_PASSWORD: z.string().min(1).max(300).optional(),
    SMTP_FROM: z.string().trim().min(1).max(200).optional(),
    INVITATION_SETUP_TOKEN_HANDOFF: z.enum(['true', 'false']).optional(),
    INVITATION_DELIVERY_KEY: z.string().min(1).max(200).optional(),
    TURNSTILE_SECRET_KEY: z.string().trim().min(1).max(200).optional(),
    TURNSTILE_ALLOWED_HOSTNAMES: z.string().trim().min(1).max(500).optional(),
    LOGIN_RATE_LIMIT_STORE: z.enum(['memory', 'redis']).optional(),
    REDIS_URL: z.string().trim().min(1).max(300).optional(),
    LOGIN_RATE_LIMIT_HMAC_KEY: z.string().trim().min(32).max(200).optional(),
    TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    LOGIN_IP_LIMIT: z.coerce.number().int().min(5).max(1_000).default(60),
    LOGIN_IP_WINDOW_SECONDS: z.coerce.number().int().min(10).max(3_600).default(60),
    LOGIN_PAIR_DELAY_AFTER: z.coerce.number().int().min(1).max(100).default(5),
    LOGIN_PAIR_DELAY_MS: z.coerce.number().int().min(0).max(2_000).default(300),
    LOGIN_PAIR_LIMIT: z.coerce.number().int().min(3).max(100).default(12),
    LOGIN_PAIR_WINDOW_SECONDS: z.coerce.number().int().min(30).max(3_600).default(900),
    LOGIN_PAIR_BLOCK_SECONDS: z.coerce.number().int().min(10).max(900).default(120),
    LOGIN_GLOBAL_LIMIT: z.coerce.number().int().min(20).max(100_000).default(500),
    LOGIN_GLOBAL_WINDOW_SECONDS: z.coerce.number().int().min(10).max(3_600).default(60),
    LOGIN_GLOBAL_DELAY_MS: z.coerce.number().int().min(0).max(2_000).default(400),
    REGISTRATION_TIMING_FLOOR_MS: z.coerce.number().int().min(0).max(3_000).default(500),
  })
  .superRefine((env, ctx) => {
    let appEnv: AppEnvironment;
    try {
      appEnv = resolveAppEnvironment(env);
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message: error instanceof Error ? error.message : 'APP_ENV and NODE_ENV disagree',
        path: ['APP_ENV'],
      });
      return;
    }
    const strict = isStrictAppEnvironment(appEnv);
    const staging = appEnv === 'staging';
    for (const name of ['PASSWORD_RESET_ORIGIN', 'EMAIL_VERIFICATION_ORIGIN'] as const) {
      const error = publicOriginError(env[name], appEnv, name, staging);
      if (error) ctx.addIssue({ code: 'custom', message: error, path: [name] });
    }
    const corsError = corsOriginError(env.CORS_ORIGINS, appEnv);
    if (corsError) ctx.addIssue({ code: 'custom', message: corsError, path: ['CORS_ORIGINS'] });
    if (isStrictAppEnvironment(appEnv)) {
      try {
        assertStrictDatabase(appEnv, env);
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          message: error instanceof Error ? error.message : 'DATABASE_URL must identify one database',
          path: ['DATABASE_URL'],
        });
      }
    }
    const store = env.LOGIN_RATE_LIMIT_STORE ?? (strict ? 'redis' : 'memory');
    if (strict && store !== 'redis') {
      ctx.addIssue({
        code: 'custom',
        message: 'LOGIN_RATE_LIMIT_STORE must be redis',
        path: ['LOGIN_RATE_LIMIT_STORE'],
      });
    }
    if (store === 'redis' || strict) {
      const redisError = redisUrlError(env.REDIS_URL, strict);
      if (redisError) ctx.addIssue({ code: 'custom', message: redisError, path: ['REDIS_URL'] });
      if (!env.LOGIN_RATE_LIMIT_HMAC_KEY || isInsecureSecret(env.LOGIN_RATE_LIMIT_HMAC_KEY)) {
        ctx.addIssue({
          code: 'custom',
          message: 'LOGIN_RATE_LIMIT_HMAC_KEY is missing or insecure',
          path: ['LOGIN_RATE_LIMIT_HMAC_KEY'],
        });
      }
    }
    if (staging) {
      for (const [key, message] of [
        ['SMTP_HOST', 'SMTP_HOST is required in staging'],
        ['SMTP_PORT', 'SMTP_PORT is required in staging'],
        ['SMTP_USER', 'SMTP_USER is required in staging'],
        ['SMTP_PASSWORD', 'SMTP_PASSWORD is required in staging'],
        ['SMTP_FROM', 'SMTP_FROM is required in staging'],
      ] as const) {
        if (!env[key]) ctx.addIssue({ code: 'custom', message, path: [key] });
      }
      if (!env.TURNSTILE_SECRET_KEY) {
        ctx.addIssue({
          code: 'custom',
          message: 'TURNSTILE_SECRET_KEY is required in staging',
          path: ['TURNSTILE_SECRET_KEY'],
        });
      }
      if (env.SMTP_HOST && isLoopbackHost(env.SMTP_HOST)) {
        ctx.addIssue({ code: 'custom', message: 'SMTP_HOST cannot be a loopback host in staging', path: ['SMTP_HOST'] });
      }
      if ((env.SMTP_SECURE ?? 'starttls') === 'plain') {
        ctx.addIssue({ code: 'custom', message: 'SMTP_SECURE=plain is only allowed for localhost', path: ['SMTP_SECURE'] });
      }
      if (env.TURNSTILE_SECRET_KEY && isInsecureSecret(env.TURNSTILE_SECRET_KEY)) {
        ctx.addIssue({
          code: 'custom',
          message: 'TURNSTILE_SECRET_KEY is missing or insecure',
          path: ['TURNSTILE_SECRET_KEY'],
        });
      }
    }
    const requiredTurnstileHosts = staging
      ? [originHostname(env.EMAIL_VERIFICATION_ORIGIN), originHostname(env.PASSWORD_RESET_ORIGIN), ...corsHostnames(env.CORS_ORIGINS)].filter(
          (host): host is string => Boolean(host),
        )
      : [];
    const hostError = turnstileHostError(env.TURNSTILE_ALLOWED_HOSTNAMES, appEnv, Boolean(env.TURNSTILE_SECRET_KEY), requiredTurnstileHosts);
    if (hostError) ctx.addIssue({ code: 'custom', message: hostError, path: ['TURNSTILE_ALLOWED_HOSTNAMES'] });
    if (env.SMTP_HOST) {
      if (!env.SMTP_FROM || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.SMTP_FROM)) {
        ctx.addIssue({ code: 'custom', message: 'SMTP_FROM must be an email address', path: ['SMTP_FROM'] });
      }
      const localSmtp = isLoopbackHost(env.SMTP_HOST);
      if ((env.SMTP_SECURE ?? 'starttls') === 'plain' && !localSmtp) {
        ctx.addIssue({ code: 'custom', message: 'SMTP_SECURE=plain is only allowed for localhost', path: ['SMTP_SECURE'] });
      }
      if (strict && appEnv !== 'staging' && !env.SMTP_PASSWORD) {
        ctx.addIssue({ code: 'custom', message: 'SMTP_PASSWORD is required in production', path: ['SMTP_PASSWORD'] });
      }
      if (strict && env.SMTP_PASSWORD && isInsecureSecret(env.SMTP_PASSWORD)) {
        ctx.addIssue({ code: 'custom', message: 'SMTP_PASSWORD is missing or insecure', path: ['SMTP_PASSWORD'] });
      }
    }
    const deliveryKeyError = invitationDeliveryKeyError(
      env.INVITATION_DELIVERY_KEY,
      env.PIN_ENCRYPTION_KEY,
      env.JWT_ACCESS_SECRET,
      Boolean(env.SMTP_HOST) || staging,
      staging,
    );
    if (deliveryKeyError) {
      ctx.addIssue({ code: 'custom', message: deliveryKeyError, path: ['INVITATION_DELIVERY_KEY'] });
    }
    if (env.NOTIFICATION_DELIVERY === 'mock' && strict) {
      ctx.addIssue({
        code: 'custom',
        message: 'Production cannot use the mock notification transport',
        path: ['NOTIFICATION_DELIVERY'],
      });
    }
    if (env.NOTIFICATION_DELIVERY === 'webhook') {
      let webhook: URL | null = null;
      try {
        webhook = env.NOTIFICATION_WEBHOOK_URL ? new URL(env.NOTIFICATION_WEBHOOK_URL) : null;
      } catch {
        webhook = null;
      }
      const localhost = webhook ? isLoopbackHost(webhook.hostname) : false;
      const https = webhook?.protocol === 'https:';
      const httpLocal = !strict && webhook?.protocol === 'http:' && localhost;
      if (!https && !httpLocal) {
        ctx.addIssue({
          code: 'custom',
          message: 'NOTIFICATION_WEBHOOK_URL must be an https URL',
          path: ['NOTIFICATION_WEBHOOK_URL'],
        });
      }
      if (!env.NOTIFICATION_WEBHOOK_TOKEN || isInsecureSecret(env.NOTIFICATION_WEBHOOK_TOKEN)) {
        ctx.addIssue({
          code: 'custom',
          message: 'NOTIFICATION_WEBHOOK_TOKEN is missing or insecure',
          path: ['NOTIFICATION_WEBHOOK_TOKEN'],
        });
      }
    }
    if (!strict) return;
    if (isInsecureSecret(env.JWT_ACCESS_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Production rejected an insecure JWT_ACCESS_SECRET',
        path: ['JWT_ACCESS_SECRET'],
      });
    }
    if (isInsecureSecret(env.PIN_ENCRYPTION_KEY)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Production rejected an insecure PIN_ENCRYPTION_KEY',
        path: ['PIN_ENCRYPTION_KEY'],
      });
    }
    if (usesDevelopmentDatabase(env.DATABASE_URL) || (env.APP_DATABASE_URL !== undefined && usesDevelopmentDatabase(env.APP_DATABASE_URL))) {
      ctx.addIssue({
        code: 'custom',
        message: 'Production cannot use development database credentials',
        path: ['DATABASE_URL'],
      });
    }
    if (env.WASLI_RUNTIME === 'development') {
      ctx.addIssue({
        code: 'custom',
        message: 'Production cannot start with the development Compose runtime',
        path: ['WASLI_RUNTIME'],
      });
    }
    if (env.INVITATION_SETUP_TOKEN_HANDOFF === 'true') {
      ctx.addIssue({
        code: 'custom',
        message: 'Production cannot return invitation setup tokens',
        path: ['INVITATION_SETUP_TOKEN_HANDOFF'],
      });
    }
  })
  .transform((env) => ({
    ...env,
    APP_ENV: env.APP_ENV ?? resolveAppEnvironment({ NODE_ENV: env.NODE_ENV }),
  }));

function corsHostnames(value: string): string[] {
  return value.split(',').map((origin) => originHostname(origin.trim())).filter((host): host is string => Boolean(host));
}

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function loadApiEnv(source: Record<string, unknown>): ApiEnv {
  const picked: Record<string, unknown> = {};
  for (const key of [
    'APP_ENV',
    'NODE_ENV',
    'PORT',
    'DATABASE_URL',
    'APP_DATABASE_URL',
    'APP_DB_PASSWORD',
    'CORS_ORIGINS',
    'JWT_ACCESS_SECRET',
    'PIN_ENCRYPTION_KEY',
    'ACCESS_TOKEN_TTL_SECONDS',
    'REFRESH_TOKEN_TTL_SECONDS',
    'WASLI_RUNTIME',
    'NOTIFICATION_DELIVERY',
    'NOTIFICATION_WEBHOOK_URL',
    'NOTIFICATION_WEBHOOK_TOKEN',
    'NOTIFICATION_WEBHOOK_TIMEOUT_MS',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_CALLBACK_URL',
    'PASSWORD_RESET_ORIGIN',
    'EMAIL_VERIFICATION_ORIGIN',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'SMTP_FROM',
    'INVITATION_SETUP_TOKEN_HANDOFF',
    'INVITATION_DELIVERY_KEY',
    'TURNSTILE_SECRET_KEY',
    'TURNSTILE_ALLOWED_HOSTNAMES',
    'LOGIN_RATE_LIMIT_STORE',
    'REDIS_URL',
    'LOGIN_RATE_LIMIT_HMAC_KEY',
    'TRUSTED_PROXY_HOPS',
    'LOGIN_IP_LIMIT',
    'LOGIN_IP_WINDOW_SECONDS',
    'LOGIN_PAIR_DELAY_AFTER',
    'LOGIN_PAIR_DELAY_MS',
    'LOGIN_PAIR_LIMIT',
    'LOGIN_PAIR_WINDOW_SECONDS',
    'LOGIN_PAIR_BLOCK_SECONDS',
    'LOGIN_GLOBAL_LIMIT',
    'LOGIN_GLOBAL_WINDOW_SECONDS',
    'LOGIN_GLOBAL_DELAY_MS',
    'REGISTRATION_TIMING_FLOOR_MS',
  ]) {
    const value = source[key];
    if (typeof value === 'string' && value.trim() === '') continue;
    if (value !== undefined && value !== '') {
      picked[key] = value;
    }
  }
  try {
    return apiEnvSchema.parse(picked);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new Error(error.issues.map((issue) => issue.message).join('; '));
    }
    throw new Error('Invalid API configuration');
  }
}
