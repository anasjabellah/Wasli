import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadMobileEnv, loadWebEnv, publicWebEnv } from './client-env.js';

describe('client environment', () => {
  it('leaves local web and mobile configuration usable', () => {
    expect(loadWebEnv({ NEXT_PUBLIC_API_URL: 'http://localhost:3001' })).toMatchObject({
      appEnv: 'development',
      apiUrl: 'http://localhost:3001',
    });
    expect(loadMobileEnv({ EXPO_PUBLIC_API_URL: 'http://127.0.0.1:3001' }).appEnv).toBe('development');
  });

  it('requires https staging client URLs and a public Turnstile site key', () => {
    expect(loadWebEnv({
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      NEXT_PUBLIC_APP_ENV: 'staging',
      NEXT_PUBLIC_API_URL: 'https://api.staging.example',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    })).toMatchObject({ appEnv: 'staging', turnstileSiteKey: 'sitekey_web_staging' });
    expect(() => loadWebEnv({
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      NEXT_PUBLIC_APP_ENV: 'staging',
      NEXT_PUBLIC_API_URL: 'http://api.staging.example',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    })).toThrow(/NEXT_PUBLIC_API_URL must be https/);
    expect(() => loadWebEnv({
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      NEXT_PUBLIC_APP_ENV: 'staging',
      NEXT_PUBLIC_API_URL: 'https://localhost',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    })).toThrow(/loopback/);
    expect(() => loadMobileEnv({
      EXPO_PUBLIC_APP_ENV: 'staging',
      NODE_ENV: 'production',
      EXPO_PUBLIC_API_URL: 'https://api.staging.example',
      EXPO_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_mobile_staging',
      EXPO_PUBLIC_TURNSTILE_BASE_URL: 'http://mobile.staging.example',
    })).toThrow(/EXPO_PUBLIC_TURNSTILE_BASE_URL must be https/);
  });

  it('rejects a public name for the Turnstile secret and omits the server secret from the web bundle env', () => {
    const secret = 'turnstile-secret-should-not-leak';
    expect(() => publicWebEnv({ NEXT_PUBLIC_TURNSTILE_SECRET_KEY: secret })).toThrow(/public environment name/);
    expect(() => loadMobileEnv({ EXPO_PUBLIC_TURNSTILE_SECRET_KEY: secret })).toThrow(/public environment name/);
    const client = publicWebEnv({
      TURNSTILE_SECRET_KEY: secret,
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
      GOOGLE_CLIENT_ID: 'google-client-id',
    });
    expect(client).toEqual({
      NEXT_PUBLIC_GOOGLE_CLIENT_ID: 'google-client-id',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    });
    expect(JSON.stringify(client)).not.toContain(secret);
    expect(Object.keys(client).some((key) => key.includes('SECRET'))).toBe(false);
  });

  it('rejects staging when NODE_ENV is missing or development', () => {
    expect(() => loadWebEnv({
      APP_ENV: 'staging',
      NEXT_PUBLIC_API_URL: 'https://api.staging.example',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    })).toThrow(/APP_ENV=staging requires NODE_ENV=production/);
  });

  it('rejects a staging client paired with a development Node environment', () => {
    expect(() => loadWebEnv({
      NEXT_PUBLIC_APP_ENV: 'staging',
      NODE_ENV: 'development',
      NEXT_PUBLIC_API_URL: 'https://api.staging.example',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    })).toThrow(/APP_ENV=staging requires NODE_ENV=production/);
  });

  it('requires an explicit public environment for a staging or production build', () => {
    expect(() => loadWebEnv({
      NODE_ENV: 'production',
      NEXT_PUBLIC_API_URL: 'https://api.staging.example',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    })).toThrow(/NEXT_PUBLIC_APP_ENV is required/);
    expect(() => loadMobileEnv({
      NODE_ENV: 'production',
      EXPO_PUBLIC_API_URL: 'https://api.staging.example',
      EXPO_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_mobile_staging',
      EXPO_PUBLIC_TURNSTILE_BASE_URL: 'https://mobile.staging.example',
    })).toThrow(/EXPO_PUBLIC_APP_ENV is required/);
    expect(loadWebEnv({
      NODE_ENV: 'production',
      NEXT_PUBLIC_APP_ENV: 'staging',
      NEXT_PUBLIC_API_URL: 'https://api.staging.example',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    }).appEnv).toBe('staging');
    expect(loadMobileEnv({
      NODE_ENV: 'production',
      EXPO_PUBLIC_APP_ENV: 'staging',
      EXPO_PUBLIC_API_URL: 'https://api.staging.example',
      EXPO_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_mobile_staging',
      EXPO_PUBLIC_TURNSTILE_BASE_URL: 'https://mobile.staging.example',
    }).appEnv).toBe('staging');
    expect(() => loadWebEnv({
      NODE_ENV: 'production',
      NEXT_PUBLIC_APP_ENV: 'ship',
      NEXT_PUBLIC_API_URL: 'https://api.staging.example',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    })).toThrow(/APP_ENV must be development, test, staging, or production/);
    expect(() => loadMobileEnv({
      NODE_ENV: 'production',
      EXPO_PUBLIC_APP_ENV: 'ship',
      EXPO_PUBLIC_API_URL: 'https://api.staging.example',
    })).toThrow(/APP_ENV must be development, test, staging, or production/);
  });

  it('rejects public database, Redis, SMTP, and secret names before they can be inlined', () => {
    for (const key of [
      'NEXT_PUBLIC_DATABASE_URL',
      'NEXT_PUBLIC_DB_URL',
      'EXPO_PUBLIC_REDIS_URL',
      'NEXT_PUBLIC_SMTP_PASSWORD',
      'NEXT_PUBLIC_SMTP_HOST',
      'EXPO_PUBLIC_JWT_ACCESS_SECRET',
      'NEXT_PUBLIC_PIN_ENCRYPTION_KEY',
      'EXPO_PUBLIC_INVITATION_DELIVERY_KEY',
      'NEXT_PUBLIC_LOGIN_RATE_LIMIT_HMAC_KEY',
      'NEXT_PUBLIC_SIGNING_KEY',
    ]) {
      expect(() => loadWebEnv({ [key]: 'sensitive-value' })).toThrow(/public environment name/);
      expect(() => loadMobileEnv({ [key]: 'sensitive-value' })).toThrow(/public environment name/);
    }
    expect(loadWebEnv({
      NEXT_PUBLIC_API_URL: 'http://localhost:3001',
      NEXT_PUBLIC_GOOGLE_CLIENT_ID: 'google-client-id',
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'sitekey_web_staging',
    })).toMatchObject({ apiUrl: 'http://localhost:3001', turnstileSiteKey: 'sitekey_web_staging' });
    const webConfig = readFileSync(new URL('../../../apps/web/next.config.ts', import.meta.url), 'utf8');
    const mobileConfig = readFileSync(new URL('../../../apps/mobile/app.config.ts', import.meta.url), 'utf8');
    expect(webConfig.indexOf('loadWebEnv(process.env)')).toBeLessThan(webConfig.indexOf('publicWebEnv(process.env)'));
    expect(mobileConfig).toContain('loadMobileEnv(process.env)');
  });
});
