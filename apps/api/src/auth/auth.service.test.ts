import { describe, expect, it } from 'vitest';
import { AuthService } from './auth.service.js';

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
