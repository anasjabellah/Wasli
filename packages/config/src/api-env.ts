import { z, ZodError } from 'zod';

const insecureSecretMarkers = [
  'dev-only',
  'wasli-dev-',
  'change-me',
  'changeme',
  'placeholder',
  'replace-me',
  'your-secret',
];

const developmentDatabasePasswords = new Set(['wasli', 'wasli_app']);

function insecureSecret(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized.length < 32) return true;
  if (/^(.)\1+$/.test(normalized)) return true;
  return insecureSecretMarkers.some((marker) => normalized.includes(marker));
}

function resetOriginError(value: string | undefined, production: boolean): string | null {
  if (!value) return 'PASSWORD_RESET_ORIGIN is required when SMTP is configured';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'PASSWORD_RESET_ORIGIN must be an origin';
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const pathless = url.pathname === '/' || url.pathname === '';
  if (url.username || url.password || url.search || url.hash || !pathless) {
    return 'PASSWORD_RESET_ORIGIN must be an origin without a path';
  }
  if (url.protocol === 'http:' && (!local || production)) return 'PASSWORD_RESET_ORIGIN must be https';
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'PASSWORD_RESET_ORIGIN must be http or https';
  return null;
}

function invitationDeliveryKeyError(value: string | undefined, pin: string, jwt: string, required: boolean): string | null {
  if (!value) return required ? 'INVITATION_DELIVERY_KEY is required when SMTP is configured' : null;
  if (value === pin || value === jwt) return 'INVITATION_DELIVERY_KEY must be a dedicated key';
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) return 'INVITATION_DELIVERY_KEY must be 32 bytes of base64';
  return null;
}

function usesDevelopmentDatabase(url: string): boolean {
  try {
    const parsed = new URL(url);
    return developmentDatabasePasswords.has(decodeURIComponent(parsed.password));
  } catch {
    return false;
  }
}

const apiEnvSchema = z
  .object({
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
    SMTP_HOST: z.string().trim().min(1).max(253).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    SMTP_SECURE: z.enum(['starttls', 'tls', 'plain']).optional(),
    SMTP_USER: z.string().trim().min(1).max(200).optional(),
    SMTP_PASSWORD: z.string().min(1).max(300).optional(),
    SMTP_FROM: z.string().trim().min(1).max(200).optional(),
    INVITATION_SETUP_TOKEN_HANDOFF: z.enum(['true', 'false']).optional(),
    INVITATION_DELIVERY_KEY: z.string().min(1).max(200).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.SMTP_HOST) {
      const originError = resetOriginError(env.PASSWORD_RESET_ORIGIN, env.NODE_ENV === 'production');
      if (originError) {
        ctx.addIssue({ code: 'custom', message: originError, path: ['PASSWORD_RESET_ORIGIN'] });
      }
      if (!env.SMTP_FROM || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.SMTP_FROM)) {
        ctx.addIssue({ code: 'custom', message: 'SMTP_FROM must be an email address', path: ['SMTP_FROM'] });
      }
      const localSmtp = env.SMTP_HOST === 'localhost' || env.SMTP_HOST === '127.0.0.1';
      if ((env.SMTP_SECURE ?? 'starttls') === 'plain' && !localSmtp) {
        ctx.addIssue({ code: 'custom', message: 'SMTP_SECURE=plain is only allowed for localhost', path: ['SMTP_SECURE'] });
      }
      if (env.NODE_ENV === 'production' && !env.SMTP_PASSWORD) {
        ctx.addIssue({ code: 'custom', message: 'SMTP_PASSWORD is required in production', path: ['SMTP_PASSWORD'] });
      }
    }
    const deliveryKeyError = invitationDeliveryKeyError(
      env.INVITATION_DELIVERY_KEY,
      env.PIN_ENCRYPTION_KEY,
      env.JWT_ACCESS_SECRET,
      Boolean(env.SMTP_HOST),
    );
    if (deliveryKeyError) {
      ctx.addIssue({ code: 'custom', message: deliveryKeyError, path: ['INVITATION_DELIVERY_KEY'] });
    }
    if (env.NOTIFICATION_DELIVERY === 'mock' && env.NODE_ENV === 'production') {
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
      const localhost = webhook?.hostname === 'localhost' || webhook?.hostname === '127.0.0.1';
      const https = webhook?.protocol === 'https:';
      const httpLocal = env.NODE_ENV !== 'production' && webhook?.protocol === 'http:' && localhost;
      if (!https && !httpLocal) {
        ctx.addIssue({
          code: 'custom',
          message: 'NOTIFICATION_WEBHOOK_URL must be an https URL',
          path: ['NOTIFICATION_WEBHOOK_URL'],
        });
      }
      if (!env.NOTIFICATION_WEBHOOK_TOKEN || insecureSecret(env.NOTIFICATION_WEBHOOK_TOKEN)) {
        ctx.addIssue({
          code: 'custom',
          message: 'NOTIFICATION_WEBHOOK_TOKEN is missing or insecure',
          path: ['NOTIFICATION_WEBHOOK_TOKEN'],
        });
      }
    }
    if (env.NODE_ENV !== 'production') {
      return;
    }
    if (insecureSecret(env.JWT_ACCESS_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Production rejected an insecure JWT_ACCESS_SECRET',
        path: ['JWT_ACCESS_SECRET'],
      });
    }
    if (insecureSecret(env.PIN_ENCRYPTION_KEY)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Production rejected an insecure PIN_ENCRYPTION_KEY',
        path: ['PIN_ENCRYPTION_KEY'],
      });
    }
    if (
      usesDevelopmentDatabase(env.DATABASE_URL) ||
      (env.APP_DATABASE_URL !== undefined && usesDevelopmentDatabase(env.APP_DATABASE_URL)) ||
      env.APP_DB_PASSWORD === 'wasli_app'
    ) {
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
  });

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function loadApiEnv(source: Record<string, unknown>): ApiEnv {
  const picked: Record<string, unknown> = {};
  for (const key of [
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
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_SECURE',
    'SMTP_USER',
    'SMTP_PASSWORD',
    'SMTP_FROM',
    'INVITATION_SETUP_TOKEN_HANDOFF',
    'INVITATION_DELIVERY_KEY',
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
