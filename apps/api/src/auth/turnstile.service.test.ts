import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { TurnstileService } from './turnstile.service.js';

function service(values: Record<string, string | undefined>, fetchImpl: typeof fetch) {
  const previous = globalThis.fetch;
  globalThis.fetch = fetchImpl;
  const client = new TurnstileService({ get: (key: string) => values[key] } as never);
  return {
    client,
    restore() {
      globalThis.fetch = previous;
    },
  };
}

const configured = {
  TURNSTILE_SECRET_KEY: 'secret',
  NODE_ENV: 'test',
  TURNSTILE_ALLOWED_HOSTNAMES: 'localhost',
};

function verified(action: string, hostname = 'localhost', challengeTs = new Date().toISOString()) {
  return async () => new Response(JSON.stringify({
    success: true,
    action,
    hostname,
    challenge_ts: challengeTs,
  }), { status: 200 });
}

describe('Turnstile verification', () => {
  it('rejects a missing secret, a missing token, an outage, and an invalid token', async () => {
    const unconfigured = service({ NODE_ENV: 'production' }, fetch);
    await expect(unconfigured.client.assertValid('token', '127.0.0.1', 'login')).rejects.toBeInstanceOf(ServiceUnavailableException);
    unconfigured.restore();

    let called = false;
    const loopback = service({
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      TURNSTILE_SECRET_KEY: 'secret',
      TURNSTILE_ALLOWED_HOSTNAMES: 'localhost',
    }, async () => {
      called = true;
      return new Response('{}', { status: 200 });
    });
    await expect(loopback.client.assertValid('token', '127.0.0.1', 'login')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(called).toBe(false);
    loopback.restore();

    const missing = service(configured, fetch);
    await expect(missing.client.assertValid('', '127.0.0.1', 'login')).rejects.toBeInstanceOf(BadRequestException);
    missing.restore();

    const outage = service(configured, async () => {
      throw new Error('down');
    });
    await expect(outage.client.assertValid('token', '127.0.0.1', 'login')).rejects.toBeInstanceOf(ServiceUnavailableException);
    outage.restore();

    const invalid = service(configured, async () => new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), { status: 200 }));
    await expect(invalid.client.assertValid('token', '127.0.0.1', 'login')).rejects.toBeInstanceOf(BadRequestException);
    invalid.restore();
  });

  it('accepts a browser login token only when the provider confirms the action and hostname', async () => {
    let sent = '';
    const ok = service(configured, async (_input, init) => {
      sent = String(init?.body);
      return new Response(JSON.stringify({
        success: true,
        action: 'login',
        hostname: 'localhost',
        challenge_ts: new Date().toISOString(),
      }), { status: 200 });
    });
    await ok.client.assertValid('widget-token', '127.0.0.1', 'login');
    expect(sent).toContain('response=widget-token');
    expect(sent).not.toContain('secret=secret-logged');
    ok.restore();
  });

  it('accepts one exact action and rejects a token issued for another action', async () => {
    const mobile = service(configured, verified('mobile_login'));
    await mobile.client.assertValid('mobile-token', '127.0.0.1', 'mobile_login');
    mobile.restore();

    const loginOnMobile = service(configured, verified('login'));
    await expect(loginOnMobile.client.assertValid('browser-token', '127.0.0.1', 'mobile_login')).rejects.toMatchObject({
      response: { code: 'CAPTCHA_FAILED' },
    });
    loginOnMobile.restore();

    const mobileOnLogin = service(configured, verified('mobile_login'));
    await expect(mobileOnLogin.client.assertValid('mobile-token', '127.0.0.1', 'login')).rejects.toMatchObject({
      response: { code: 'CAPTCHA_FAILED' },
    });
    mobileOnLogin.restore();

    const registerOnLogin = service(configured, verified('register'));
    await expect(registerOnLogin.client.assertValid('register-token', '127.0.0.1', 'login')).rejects.toMatchObject({
      response: { code: 'CAPTCHA_FAILED' },
    });
    registerOnLogin.restore();

    const loginOnRegister = service(configured, verified('login'));
    await expect(loginOnRegister.client.assertValid('browser-token', '127.0.0.1', 'register')).rejects.toMatchObject({
      response: { code: 'CAPTCHA_FAILED' },
    });
    loginOnRegister.restore();
  });

  it('rejects the wrong host, a stale challenge, and a replayed token', async () => {
    const wrongHost = service(configured, verified('mobile_login', 'evil.example'));
    await expect(wrongHost.client.assertValid('mobile-token', '127.0.0.1', 'mobile_login')).rejects.toBeInstanceOf(BadRequestException);
    wrongHost.restore();

    const stale = service(configured, verified('login', 'localhost', new Date(Date.now() - 301_000).toISOString()));
    await expect(stale.client.assertValid('old-token', '127.0.0.1', 'login')).rejects.toMatchObject({
      response: { code: 'CAPTCHA_FAILED' },
    });
    stale.restore();

    const replayed = service(configured, async () => new Response(JSON.stringify({
      success: true,
      action: 'login',
      hostname: 'localhost',
      challenge_ts: new Date().toISOString(),
      'error-codes': ['timeout-or-duplicate'],
    }), { status: 200 }));
    await expect(replayed.client.assertValid('used-token', '127.0.0.1', 'login')).rejects.toMatchObject({
      response: { code: 'CAPTCHA_FAILED' },
    });
    replayed.restore();
  });

  it('does not let a provider outage or a missing challenge context through', async () => {
    const timeout = service(configured, async () => new Response('unavailable', { status: 503 }));
    await expect(timeout.client.assertValid('token', '127.0.0.1', 'login')).rejects.toMatchObject({
      response: { code: 'CAPTCHA_UNAVAILABLE' },
    });
    timeout.restore();

    const bare = service(configured, async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
    await expect(bare.client.assertValid('token', '127.0.0.1', 'login')).rejects.toBeInstanceOf(BadRequestException);
    bare.restore();
  });
});
