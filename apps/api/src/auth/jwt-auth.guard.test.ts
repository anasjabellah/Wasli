import { createHmac } from 'node:crypto';
import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AuthService } from './auth.service.js';
import type { AuthContext } from './auth.types.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { TokenService } from './token.service.js';

const secret = 'test-access-secret-with-32-characters';
const userId = '6d9c0c3e-4e2a-4c1b-9d2a-0c5b8a7e6f11';

function tokens(): TokenService {
  return new TokenService({
    getOrThrow: (key: string) => {
      if (key === 'JWT_ACCESS_SECRET') return secret;
      if (key === 'ACCESS_TOKEN_TTL_SECONDS') return 900;
      if (key === 'REFRESH_TOKEN_TTL_SECONDS') return 3600;
      throw new Error(key);
    },
  } as never);
}

function guardFor(tokenService: TokenService, allowDatabase: boolean) {
  const tx = {
    refreshToken: {
      findFirst: async () => ({
        id: 'session-1',
        userId,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      }),
    },
    user: {
      findFirst: async () => ({
        id: userId,
        email: 'parent@example.com',
        firstName: 'Salma',
        lastName: 'Bennani',
        phone: null,
        locale: 'fr',
        status: 'ACTIVE',
        deletedAt: null,
      }),
    },
    centerMembership: {
      findMany: async () => [{ centerId: 'center-1', role: 'PARENT' as const }],
    },
  };
  const prisma = {
    withPlatformAccess: async <T>(fn: (client: typeof tx) => Promise<T>) => {
      if (!allowDatabase) throw new Error('database should not be used');
      return fn(tx);
    },
  };
  const auth = new AuthService(prisma as never, { hash: async () => 'hash', verify: async () => false } as never, tokenService);
  return new JwtAuthGuard(auth);
}

function http(authorization?: string): { context: ExecutionContext; request: { auth?: AuthContext } } {
  const request: { header: (name: string) => string | undefined; auth?: AuthContext } = {
    header: (name) => (name.toLowerCase() === 'authorization' ? authorization : undefined),
  };
  return {
    request,
    context: { switchToHttp: () => ({ getRequest: () => request }) } as ExecutionContext,
  };
}

function signedToken(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

describe('JWT auth guard', () => {
  it('accepts a valid access token and attaches the authenticated context', async () => {
    const tokenService = tokens();
    const guard = guardFor(tokenService, true);
    const issued = tokenService.signAccessToken(userId, 'session-1');
    const { context, request } = http(`Bearer ${issued.token}`);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.auth).toEqual({
      userId,
      email: 'parent@example.com',
      firstName: 'Salma',
      lastName: 'Bennani',
      phone: null,
      locale: 'fr',
      roles: ['PARENT'],
      centers: [{ centerId: 'center-1', role: 'PARENT' }],
    });
  });

  it('rejects a missing bearer token', async () => {
    const guard = guardFor(tokens(), false);
    const missing = http();
    await expect(guard.canActivate(missing.context)).rejects.toMatchObject({
      response: { code: 'UNAUTHENTICATED', message: 'Authentification requise.' },
    });
    expect(missing.request.auth).toBeUndefined();
    const otherScheme = http('Basic abcdef');
    await expect(guard.canActivate(otherScheme.context)).rejects.toMatchObject({
      response: { code: 'UNAUTHENTICATED', message: 'Authentification requise.' },
    });
  });

  it('rejects a malformed token', async () => {
    const guard = guardFor(tokens(), false);
    const { context, request } = http('Bearer not-a-token');
    await expect(guard.canActivate(context)).rejects.toMatchObject({
      response: { code: 'SESSION_EXPIRED', message: 'Session expirée.' },
    });
    expect(request.auth).toBeUndefined();
  });

  it('rejects a token with an invalid signature', async () => {
    const tokenService = tokens();
    const issued = tokenService.signAccessToken(userId, 'session-1').token;
    const [header, body, signature] = issued.split('.');
    const flipped = `${signature?.slice(0, -1)}${signature?.endsWith('a') ? 'b' : 'a'}`;
    const { context, request } = http(`Bearer ${header}.${body}.${flipped}`);
    await expect(guardFor(tokenService, false).canActivate(context)).rejects.toMatchObject({
      response: { code: 'SESSION_EXPIRED', message: 'Session expirée.' },
    });
    expect(request.auth).toBeUndefined();
  });

  it('rejects a refresh token presented as an access token', async () => {
    const tokenService = tokens();
    const refresh = tokenService.createRefreshToken();
    const now = Math.floor(Date.now() / 1000);
    const wrongType = signedToken({ sub: userId, sid: 'session-1', typ: 'refresh', iat: now, exp: now + 900 });
    const guard = guardFor(tokenService, false);
    const opaque = http(`Bearer ${refresh.token}`);
    await expect(guard.canActivate(opaque.context)).rejects.toMatchObject({
      response: { code: 'SESSION_EXPIRED', message: 'Session expirée.' },
    });
    expect(opaque.request.auth).toBeUndefined();
    const typed = http(`Bearer ${wrongType}`);
    await expect(guard.canActivate(typed.context)).rejects.toMatchObject({
      response: { code: 'UNAUTHENTICATED', message: 'Authentification requise.' },
    });
    expect(typed.request.auth).toBeUndefined();
  });
});
