import { describe, expect, it } from 'vitest';
import { parentCopy } from '../../../../packages/shared/src/parent-copy';
import {
  acceptedBaseUrl,
  acceptedChallengeToken,
  allowedChallengeRequest,
  challengeHtml,
  loginMayProceed,
  parseChallengeMessage,
} from './turnstile-challenge';

describe('mobile Turnstile challenge', () => {
  it('builds a provider challenge and ignores a client-side pass flag', () => {
    const html = challengeHtml('0x4AAAAAAAexamplekey');
    expect(html).toContain('https://challenges.cloudflare.com/turnstile/v0/api.js');
    expect(html).toContain('"mobile_login"');
    expect(html).toContain('"0x4AAAAAAAexamplekey"');
    expect(html).not.toContain('captchaPassed');
    expect(parseChallengeMessage('{"captchaPassed":true}')).toEqual({ type: 'ignore' });
    expect(parseChallengeMessage('{"type":"token","token":"provider-token-value"}')).toEqual({
      type: 'token',
      token: 'provider-token-value',
    });
    expect(parseChallengeMessage('{"type":"expired"}')).toEqual({ type: 'expired' });
    expect(parseChallengeMessage('{"type":"error"}')).toEqual({ type: 'error' });
    expect(parseChallengeMessage('not-json')).toEqual({ type: 'ignore' });
    expect(html).not.toContain('TURNSTILE_SECRET');
    expect(html).not.toContain('"login"');
    expect(html).not.toContain('"register"');
    expect(loginMayProceed('')).toBe(false);
    expect(loginMayProceed('provider-token-value')).toBe(true);
    expect(acceptedChallengeToken(parseChallengeMessage('{"type":"expired"}'))).toBe('');
    expect(acceptedChallengeToken(parseChallengeMessage('{"type":"error"}'))).toBe('');
    expect(acceptedChallengeToken(parseChallengeMessage('{"captchaPassed":true}'))).toBe('');
    expect(acceptedBaseUrl('http://localhost')).toBe('http://localhost');
    expect(acceptedBaseUrl('https://app.wasli.example')).toBe('https://app.wasli.example');
    expect(acceptedBaseUrl('http://app.wasli.example')).toBeNull();
    expect(acceptedBaseUrl('https://user:secret@app.wasli.example')).toBeNull();
    const base = 'https://app.wasli.example';
    expect(allowedChallengeRequest('about:blank', base)).toBe(true);
    expect(allowedChallengeRequest('https://app.wasli.example/login', base)).toBe(true);
    expect(allowedChallengeRequest('https://challenges.cloudflare.com/turnstile/v0/api.js', base)).toBe(true);
    expect(allowedChallengeRequest('http://challenges.cloudflare.com/turnstile/v0/api.js', base)).toBe(false);
    expect(allowedChallengeRequest('https://evil.example/phish', base)).toBe(false);
    expect(allowedChallengeRequest('javascript:alert(1)', base)).toBe(false);
    expect(parentCopy.fr.retry).toBe('Réessayer');
    expect(parentCopy.ar.retry).toBe('إعادة المحاولة');
    expect(parentCopy.fr.errors.CAPTCHA_FAILED).not.toBe(parentCopy.ar.errors.CAPTCHA_FAILED);
    expect(parentCopy.fr.errors.CAPTCHA_UNAVAILABLE.length).toBeGreaterThan(0);
    expect(parentCopy.ar.errors.CAPTCHA_UNAVAILABLE.length).toBeGreaterThan(0);
  });
});
