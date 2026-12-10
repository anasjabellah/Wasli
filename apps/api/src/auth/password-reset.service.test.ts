import { describe, expect, it } from 'vitest';
import { PasswordResetService } from './password-reset.service.js';
import { hashToken } from './token.service.js';

type ResetRow = { id: string; userId: string; tokenHash: string; expiresAt: Date; usedAt: Date | null };

function harness(options?: { failDelivery?: boolean }) {
  const users = [{ id: 'user-1', email: 'parent@example.com', status: 'ACTIVE' as const, deletedAt: null, passwordHash: 'old' }];
  const tokens: ResetRow[] = [];
  const revoked: string[] = [];
  let delivered: string | null = null;
  const tx = {
    user: {
      findFirst: async ({ where }: { where: { email: string; status: string } }) =>
        users.find((user) => user.email === where.email && user.status === where.status) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { passwordHash: string } }) => {
        const user = users.find((item) => item.id === where.id);
        if (user) user.passwordHash = data.passwordHash;
      },
    },
    passwordResetToken: {
      updateMany: async ({ where, data }: { where: { userId: string; usedAt: null }; data: { usedAt: Date } }) => {
        for (const token of tokens) {
          if (token.userId === where.userId && token.usedAt === null) token.usedAt = data.usedAt;
        }
      },
      create: async ({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date } }) => {
        tokens.push({ id: `reset-${tokens.length + 1}`, usedAt: null, ...data });
      },
      findUnique: async ({ where }: { where: { tokenHash: string } }) => tokens.find((token) => token.tokenHash === where.tokenHash) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { usedAt: Date } }) => {
        const token = tokens.find((item) => item.id === where.id);
        if (token) token.usedAt = data.usedAt;
      },
    },
    refreshToken: {
      updateMany: async ({ where }: { where: { userId: string } }) => {
        revoked.push(where.userId);
      },
    },
  };
  const prisma = { withPlatformAccess: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx) };
  const notifier = {
    send: async (_email: string, token: string) => {
      if (options?.failDelivery) throw new Error('delivery failed');
      delivered = token;
    },
  };
  const passwords = { hash: async (password: string) => `hashed:${password}` };
  return {
    service: new PasswordResetService(prisma as never, passwords as never, notifier as never),
    users,
    tokens,
    revoked,
    sent: () => delivered,
  };
}

describe('password reset', () => {
  it('accepts an unknown email without creating a token', async () => {
    const { service, tokens, sent } = harness();
    await expect(service.request('missing@example.com')).resolves.toEqual({ status: 'accepted' });
    expect(tokens).toHaveLength(0);
    expect(sent()).toBeNull();
  });

  it('resets a valid token once, rejects reuse and expiry, and revokes sessions', async () => {
    const state = harness();
    await state.service.request('parent@example.com');
    const token = state.sent();
    expect(token).toBeTruthy();
    expect(state.tokens[0]?.tokenHash).toBe(hashToken(token ?? ''));
    await expect(state.service.reset(token ?? '', 'Correct-horse-1')).resolves.toEqual({ status: 'reset' });
    expect(state.users[0]?.passwordHash).toBe('hashed:Correct-horse-1');
    expect(state.revoked).toEqual(['user-1']);
    await expect(state.service.reset(token ?? '', 'Another-horse-2')).rejects.toMatchObject({ response: { code: 'INVALID_RESET_TOKEN' } });

    state.tokens.push({
      id: 'expired',
      userId: 'user-1',
      tokenHash: hashToken('expired-token-value-123456'),
      expiresAt: new Date(Date.now() - 1000),
      usedAt: null,
    });
    await expect(state.service.reset('expired-token-value-123456', 'Another-horse-2')).rejects.toMatchObject({ response: { code: 'INVALID_RESET_TOKEN' } });
  });

  it('keeps the generic response when delivery throws and leaves the token usable', async () => {
    const { service, tokens } = harness({ failDelivery: true });
    await expect(service.request('parent@example.com')).resolves.toEqual({ status: 'accepted' });
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.usedAt).toBeNull();
  });
});
