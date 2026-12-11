import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TokenService } from './token.service.js';

const secret = 'test-access-secret-with-32-characters';

function service(ttl = 900): TokenService {
  return new TokenService({
    getOrThrow: (key: string) => {
      if (key === 'JWT_ACCESS_SECRET') return secret;
      if (key === 'ACCESS_TOKEN_TTL_SECONDS') return ttl;
      if (key === 'REFRESH_TOKEN_TTL_SECONDS') return 3600;
      throw new Error(key);
    },
  } as never);
}

function signedToken(payload: Record<string, unknown>, signingSecret = secret): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', signingSecret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function rejection(token: string): unknown {
  try {
    service().verifyAccessToken(token);
  } catch (error) {
    return error;
  }
  throw new Error('expected verifyAccessToken to reject');
}

describe('access tokens', () => {
  const userId = '6d9c0c3e-4e2a-4c1b-9d2a-0c5b8a7e6f11';

  it('round-trips the user id and rejects an expired token', () => {
    const tokens = service();
    const issued = tokens.signAccessToken(userId, 'session-1');
    expect(tokens.verifyAccessToken(issued.token)).toEqual({ userId, sessionId: 'session-1' });
    expect(() => service(-60).verifyAccessToken(service(-60).signAccessToken('user', 'session-1').token)).toThrow();
  });

  it('accepts a correctly signed unexpired access token', () => {
    const issued = service().signAccessToken(userId, 'session-1');
    expect(service().verifyAccessToken(issued.token)).toEqual({ userId, sessionId: 'session-1' });
  });

  it('rejects a token whose signature does not match the access secret', () => {
    const issued = service().signAccessToken(userId, 'session-1').token;
    const [header, body, signature] = issued.split('.');
    const flipped = `${signature?.slice(0, -1)}${signature?.endsWith('a') ? 'b' : 'a'}`;
    expect(rejection(`${header}.${body}.${flipped}`)).toMatchObject({
      response: { code: 'SESSION_EXPIRED', message: 'Session expirée.' },
    });
  });

  it('rejects a malformed token', () => {
    for (const token of ['not-a-token', 'only.two', 'a.b.c.d', '']) {
      expect(rejection(token)).toMatchObject({
        response: { code: 'SESSION_EXPIRED', message: 'Session expirée.' },
      });
    }
  });

  it('rejects a correctly signed token whose type is not access', () => {
    const now = Math.floor(Date.now() / 1000);
    const token = signedToken({
      sub: userId,
      sid: 'session-1',
      typ: 'refresh',
      iat: now,
      exp: now + 900,
    });
    expect(rejection(token)).toMatchObject({
      response: { code: 'UNAUTHENTICATED', message: 'Authentification requise.' },
    });
  });

  it('rejects an expired access token with the expired-session error', () => {
    const expired = service(-60).signAccessToken(userId, 'session-1').token;
    expect(rejection(expired)).toMatchObject({
      response: { code: 'SESSION_EXPIRED', message: 'Session expirée.' },
    });
  });
});
