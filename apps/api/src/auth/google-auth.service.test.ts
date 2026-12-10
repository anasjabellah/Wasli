import { describe, expect, it } from 'vitest';
import { GoogleAuthService } from './google-auth.service.js';

type UserRow = { id: string; email: string; status: 'ACTIVE' | 'INACTIVE'; deletedAt: null };
type LinkRow = { userId: string; subject: string; email: string };

function harness(options?: { users?: UserRow[]; links?: LinkRow[] }) {
  const users = options?.users ?? [];
  const links = options?.links ?? [];
  const sessions: string[] = [];
  const tx = {
    googleIdentity: {
      findUnique: async ({ where }: { where: { subject?: string; userId?: string } }) =>
        links.find((link) => (where.subject ? link.subject === where.subject : link.userId === where.userId)) ?? null,
      create: async ({ data }: { data: LinkRow }) => {
        links.push(data);
        return data;
      },
    },
    user: {
      findFirst: async ({ where }: { where: { email?: string; deletedAt: null } }) =>
        users.find((user) => user.email === where.email && user.deletedAt === null) ?? null,
      create: async ({ data }: { data: { email: string } }) => {
        const user = { id: `user-${users.length + 1}`, email: data.email, status: 'ACTIVE' as const, deletedAt: null };
        users.push(user);
        return user;
      },
    },
    auditLog: { create: async () => ({}) },
    centerMembership: { update: async () => { throw new Error('membership changed'); } },
  };
  const prisma = { withPlatformAccess: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx) };
  const verifier = { verify: async () => ({ subject: 'google-subject-1', email: 'parent@example.com', emailVerified: true as const, nonce: 'nonce-12345678' }) };
  const auth = { establishSession: async (userId: string) => { sessions.push(userId); return { userId }; } };
  return {
    service: new GoogleAuthService(prisma as never, verifier as never, auth as never),
    users,
    links,
    sessions,
    verifier,
  };
}

describe('Google account linking', () => {
  it('signs in an identity that is already linked without changing memberships', async () => {
    const { service, sessions } = harness({
      users: [{ id: 'user-1', email: 'parent@example.com', status: 'ACTIVE', deletedAt: null }],
      links: [{ userId: 'user-1', subject: 'google-subject-1', email: 'parent@example.com' }],
    });
    await expect(service.signIn('credential-token-value', 'nonce-12345678', {})).resolves.toEqual({ userId: 'user-1' });
    expect(sessions).toEqual(['user-1']);
  });

  it('links a verified Google email to the existing account and then signs in', async () => {
    const { service, links, sessions } = harness({
      users: [{ id: 'user-1', email: 'parent@example.com', status: 'ACTIVE', deletedAt: null }],
    });
    await service.signIn('credential-token-value', undefined, {});
    expect(links).toEqual([{ userId: 'user-1', subject: 'google-subject-1', email: 'parent@example.com' }]);
    expect(sessions).toEqual(['user-1']);
  });

  it('rejects a second Google identity on the same account and a duplicate subject', async () => {
    const conflict = harness({
      users: [{ id: 'user-1', email: 'parent@example.com', status: 'ACTIVE', deletedAt: null }],
      links: [{ userId: 'user-1', subject: 'other-subject', email: 'parent@example.com' }],
    });
    await expect(conflict.service.signIn('credential-token-value', undefined, {})).rejects.toMatchObject({
      response: { code: 'GOOGLE_ACCOUNT_CONFLICT' },
    });
    const duplicate = harness({
      links: [{ userId: 'user-2', subject: 'google-subject-1', email: 'other@example.com' }],
    });
    await expect(duplicate.service.link({ userId: 'user-1', email: 'parent@example.com' } as never, 'credential-token-value', undefined)).rejects.toMatchObject({
      response: { code: 'GOOGLE_ALREADY_LINKED' },
    });
  });

  it('does not create a privileged account for an unknown Google identity', async () => {
    const { service, users } = harness();
    await expect(service.signIn('credential-token-value', undefined, {})).rejects.toMatchObject({
      response: { code: 'GOOGLE_ACCOUNT_NOT_FOUND' },
    });
    expect(users).toHaveLength(0);
  });

  it('refuses public parent registration without creating an account', async () => {
    const { service, links, sessions, users } = harness();
    await expect(service.registerParent({ firstName: 'Salma', lastName: 'Bennani', credential: 'credential-token-value' }, undefined)).rejects.toMatchObject({
      response: { code: 'REGISTRATION_CLOSED' },
    });
    expect(links).toHaveLength(0);
    expect(sessions).toHaveLength(0);
    expect(users).toHaveLength(0);
  });

  it('rejects a nonce mismatch before linking', async () => {
    const { service, links } = harness({
      users: [{ id: 'user-1', email: 'parent@example.com', status: 'ACTIVE', deletedAt: null }],
    });
    await expect(service.signIn('credential-token-value', 'different-nonce', {})).rejects.toMatchObject({
      response: { code: 'GOOGLE_STATE_MISMATCH' },
    });
    expect(links).toHaveLength(0);
  });
});
