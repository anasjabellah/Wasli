import { publicOriginError, resolveAppEnvironment, type AppEnvironment } from './environment.js';

const siteKeyPattern = /^[A-Za-z0-9_-]{8,200}$/;
const publicPrefix = /^(?:NEXT_PUBLIC_|EXPO_PUBLIC_)/i;
const sensitivePublicName = /SECRET|PASSWORD|TOKEN|DATABASE|DB_URL|DB_HOST|DB_USER|DB_NAME|DB_PASSWORD|REDIS|SMTP|JWT|SIGNING|ENCRYPTION|INVITATION|HMAC|PRIVATE_KEY|CREDENTIAL|PASSPHRASE|(?:^|_)PIN(?:_|$)/i;

export type ClientEnv = {
  appEnv: AppEnvironment;
  apiUrl?: string;
  turnstileSiteKey?: string;
  turnstileBaseUrl?: string;
};

export function assertNoPublicSecret(source: Record<string, unknown>): void {
  for (const key of Object.keys(source)) {
    if (publicPrefix.test(key) && sensitivePublicName.test(key)) {
      throw new Error('Secret keys must not use a public environment name');
    }
  }
}

export function publicWebEnv(source: Record<string, unknown>): Record<string, string> {
  assertNoPublicSecret(source);
  const result: Record<string, string> = {};
  const google = text(source.NEXT_PUBLIC_GOOGLE_CLIENT_ID) || text(source.GOOGLE_CLIENT_ID);
  const turnstile = text(source.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  if (google) result.NEXT_PUBLIC_GOOGLE_CLIENT_ID = google;
  if (turnstile) result.NEXT_PUBLIC_TURNSTILE_SITE_KEY = turnstile;
  return result;
}

export function loadWebEnv(source: Record<string, unknown>): ClientEnv {
  assertNoPublicSecret(source);
  const appEnv = resolveClientEnvironment(source, 'NEXT_PUBLIC_APP_ENV');
  const apiUrl = text(source.NEXT_PUBLIC_API_URL);
  const turnstileSiteKey = text(source.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
  assertClientTarget(appEnv, apiUrl, turnstileSiteKey, 'NEXT_PUBLIC_API_URL', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY');
  return { appEnv, apiUrl, turnstileSiteKey };
}

export function loadMobileEnv(source: Record<string, unknown>): ClientEnv {
  assertNoPublicSecret(source);
  const appEnv = resolveClientEnvironment(source, 'EXPO_PUBLIC_APP_ENV');
  const apiUrl = text(source.EXPO_PUBLIC_API_URL);
  const turnstileSiteKey = text(source.EXPO_PUBLIC_TURNSTILE_SITE_KEY);
  const turnstileBaseUrl = text(source.EXPO_PUBLIC_TURNSTILE_BASE_URL);
  assertClientTarget(appEnv, apiUrl, turnstileSiteKey, 'EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_TURNSTILE_SITE_KEY');
  if (appEnv === 'staging' || appEnv === 'production') {
    const error = publicOriginError(turnstileBaseUrl, appEnv, 'EXPO_PUBLIC_TURNSTILE_BASE_URL', appEnv === 'staging');
    if (error) throw new Error(error);
  }
  return { appEnv, apiUrl, turnstileSiteKey, turnstileBaseUrl };
}

function resolveClientEnvironment(source: Record<string, unknown>, publicName: 'NEXT_PUBLIC_APP_ENV' | 'EXPO_PUBLIC_APP_ENV'): AppEnvironment {
  const appEnv = text(source.APP_ENV);
  const publicEnv = text(source[publicName]);
  if (appEnv && publicEnv && appEnv !== publicEnv) {
    throw new Error(`APP_ENV and ${publicName} must match`);
  }
  const nodeEnv = text(source.NODE_ENV) || 'development';
  if (nodeEnv === 'production' && !publicEnv) {
    throw new Error(`${publicName} is required for a production or staging build`);
  }
  const explicit = publicEnv || appEnv;
  if (!explicit) return 'development';
  return resolveAppEnvironment({ APP_ENV: explicit, NODE_ENV: nodeEnv });
}

function assertClientTarget(appEnv: AppEnvironment, apiUrl: string | undefined, siteKey: string | undefined, apiName: string, siteKeyName: string): void {
  if (appEnv !== 'staging' && appEnv !== 'production') return;
  const error = publicOriginError(apiUrl, appEnv, apiName, true);
  if (error) throw new Error(error);
  if (appEnv === 'staging' && !siteKey) throw new Error(`${siteKeyName} is required in staging`);
  if (siteKey && !siteKeyPattern.test(siteKey)) throw new Error(`${siteKeyName} is invalid`);
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
