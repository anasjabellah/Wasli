import { describe, expect, it } from 'vitest';
import { AuthService } from './auth.service.js';
import { hashToken } from './token.service.js';

function service(centerStatus: 'PENDING_APPROVAL' | 'REJECTED' | 'ACTIVE', userStatus: 'ACTIVE' | 'INACTIVE' = 'ACTIVE') {
  const issued: string[] = [];
  const tx = {
    user: {
      findFirst: async () => ({
        id: 'user-1',
        email: 'admin@example.com',
        firstName: 'Nadia',
        lastName: 'Alaoui',
        phone: null,
        locale: 'fr',
        status: userStatus,
        deletedAt: null,
      }),
    },
    centerMembership: {
      findMany: async () => [],
      findFirst: async () => ({
        center: { status: centerStatus, name: 'Centre QA', rejectionReason: centerStatus === 'REJECTED' ? 'Dossier incomplet' : null },
      }),
    },
    refreshToken: {
      create: async () => {
        issued.push('session');
        return { id: 'session-1' };
      },
    },
    auditLog: { create: async () => ({}) },
  };
  const prisma = { withPlatformAccess: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx) };
  const tokens = {
    createRefreshToken: () => ({ token: 'refresh-token-value', tokenHash: 'hash', expiresAt: new Date(Date.now() + 1000) }),
    signAccessToken: () => ({ token: 'access-token-value', expiresAt: new Date(Date.now() + 1000) }),
  };
  return {
    auth: new AuthService(prisma as never, { hash: async () => 'hash', verify: async () => true } as never, tokens as never),
    issued,
  };
}

describe('session issuance guards', () => {
  it('does not issue a session for a pending or rejected center', async () => {
    const pending = service('PENDING_APPROVAL');
    await expect(pending.auth.establishSession('user-1', {}, 'google')).rejects.toMatchObject({ response: { code: 'CENTER_PENDING' } });
    expect(pending.issued).toHaveLength(0);
    const rejected = service('REJECTED');
    await expect(rejected.auth.establishSession('user-1', {}, 'password')).rejects.toMatchObject({ response: { code: 'CENTER_REJECTED' } });
    expect(rejected.issued).toHaveLength(0);
  });

  it('does not issue a session for an inactive account', async () => {
    const { auth, issued } = service('ACTIVE', 'INACTIVE');
    await expect(auth.establishSession('user-1', {}, 'google')).rejects.toMatchObject({ response: { code: 'ACCOUNT_DISABLED' } });
    expect(issued).toHaveLength(0);
  });
});

function refreshService(claimCount: number) {
  const created: string[] = [];
  const token = 'refresh-token-value-0123456789';
  let lookedUp = false;
  const tx = {
    refreshToken: {
      updateMany: async ({ where }: { where: { tokenHash: string; revokedAt: null; expiresAt: { gt: Date } } }) => {
        expect(where.tokenHash).toBe(hashToken(token));
        expect(where.revokedAt).toBeNull();
        expect(where.expiresAt.gt).toBeInstanceOf(Date);
        return { count: claimCount };
      },
      findUnique: async () => {
        lookedUp = true;
        return { id: 'session-old', userId: 'user-1' };
      },
      create: async () => {
        created.push('session');
        return { id: 'session-new' };
      },
    },
    user: {
      findFirst: async () => ({
        id: 'user-1',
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
  const prisma = { withPlatformAccess: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx) };
  const tokens = {
    createRefreshToken: () => ({ token: 'replacement-refresh-token', tokenHash: 'replacement-hash', expiresAt: new Date(Date.now() + 1000) }),
    signAccessToken: () => ({ token: 'replacement-access-token', expiresAt: new Date(Date.now() + 1000) }),
  };
  return {
    auth: new AuthService(prisma as never, { hash: async () => 'hash', verify: async () => true } as never, tokens as never),
    token,
    created,
    lookedUp: () => lookedUp,
  };
}

describe('refresh token claim', () => {
  it('issues one replacement only when the conditional claim matches the live token', async () => {
    const { auth, token, created } = refreshService(1);
    const result = await auth.refresh(token, {});
    expect(created).toEqual(['session']);
    expect(result.refreshToken).toBe('replacement-refresh-token');
    expect(result.user).toEqual({
      id: 'user-1',
      email: 'parent@example.com',
      firstName: 'Salma',
      lastName: 'Bennani',
      phone: null,
      locale: 'fr',
      roles: ['PARENT'],
    });
  });

  it('rejects a lost claim with the expired-session error and does not issue a session', async () => {
    const { auth, token, created, lookedUp } = refreshService(0);
    await expect(auth.refresh(token, {})).rejects.toMatchObject({ response: { code: 'SESSION_EXPIRED', message: 'Session expirée.' } });
    expect(created).toHaveLength(0);
    expect(lookedUp()).toBe(false);
  });
});
