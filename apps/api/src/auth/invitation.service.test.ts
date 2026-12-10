import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openInvitationToken, parseInvitationDeliveryKey, sealInvitationToken } from './invitation-delivery-crypto.js';
import { invitationFailureDisposition } from './invitation-delivery.js';
import { InvitationNotifier, InvitationService } from './invitation.service.js';

const token = 'invite-token-value-1234567890';
const deliveryKey = Buffer.alloc(32, 11).toString('base64');

describe('invitation delivery', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps a sealed token unreadable without the configured key and binds it to the invitation', () => {
    const key = parseInvitationDeliveryKey(deliveryKey);
    if (!key) throw new Error('key');
    const sealed = sealInvitationToken(token, key, 'invitation-a');
    expect(sealed.ciphertext.toString('utf8')).not.toContain(token);
    expect(openInvitationToken(sealed, key, 'invitation-a')).toBe(token);
    expect(() => openInvitationToken(sealed, Buffer.alloc(32, 12), 'invitation-a')).toThrow(/INVITATION_CIPHER_FAILED/);
    expect(() => openInvitationToken(sealed, key, 'invitation-b')).toThrow(/INVITATION_CIPHER_FAILED/);
    expect(parseInvitationDeliveryKey('short')).toBeNull();
  });

  it('classifies SMTP failures without exhausting a missing configuration', () => {
    expect(invitationFailureDisposition('NOT_CONFIGURED', 5)).toBe('hold');
    expect(invitationFailureDisposition('DECRYPT_FAILED', 5)).toBe('hold');
    expect(invitationFailureDisposition('RECIPIENT', 1)).toBe('permanent');
    expect(invitationFailureDisposition('PROVIDER', 1)).toBe('retry');
    expect(invitationFailureDisposition('PROVIDER', 5)).toBe('permanent');
  });

  it('logs a delivery failure without the invitation token, ciphertext, or recipient', async () => {
    const warnings: string[] = [];
    const errors: string[] = [];
    vi.spyOn(Logger.prototype, 'warn').mockImplementation((message) => {
      warnings.push(String(message));
    });
    vi.spyOn(Logger.prototype, 'error').mockImplementation((message) => {
      errors.push(String(message));
    });
    const silent = new InvitationNotifier({ get: () => undefined } as never);
    const waiting = await silent.deliver({
      email: 'parent@example.com',
      token,
      locale: 'fr',
      centerName: 'Centre Atlas',
      role: 'PARENT',
      messageId: '<invitation@wasli.invite>',
    });
    const failing = new InvitationNotifier({
      get: (key: string) => ({
        SMTP_HOST: '127.0.0.1',
        SMTP_FROM: 'noreply@example.com',
        PASSWORD_RESET_ORIGIN: 'http://evil.example',
        SMTP_SECURE: 'plain',
      }[key]),
    } as never);
    const failed = await failing.deliver({
      email: 'parent@example.com',
      token,
      locale: 'ar',
      centerName: 'Centre Atlas',
      role: 'TEACHER',
      messageId: '<invitation@wasli.invite>',
    });
    const logs = [...warnings, ...errors].join('\n');
    expect(waiting).toBe('NOT_CONFIGURED');
    expect(failed).toBe('ORIGIN');
    expect(warnings).toEqual(['invitation delivery waiting: not_configured']);
    expect(errors).toEqual(['invitation delivery failed: ORIGIN']);
    expect(logs).not.toContain(token);
    expect(logs).not.toContain('parent@example.com');
    expect(logs).not.toContain('/invite?');
  });
});

describe('parent invitation provisioning', () => {
  const input = {
    centerId: 'center-1',
    actorUserId: 'admin-1',
    role: 'PARENT' as const,
    firstName: 'Salma',
    lastName: 'Bennani',
    email: 'salma@example.com',
    phone: '+212611000111',
  };

  function harness(values: Record<string, string | undefined>) {
    const delivery = vi.fn(async (args: { data: { ciphertext: Uint8Array } }) => args.data);
    const memberships: string[] = [];
    const tx = {
      $queryRaw: async () => [],
      user: {
        findFirst: async () => null,
        create: async (args: { data: { email: string } }) => ({ id: 'user-1', email: args.data.email }),
      },
      centerMembership: {
        create: async (args: { data: { status: string } }) => {
          memberships.push(args.data.status);
          return args.data;
        },
        findFirst: async () => null,
      },
      centerInvitation: { create: async () => ({ id: 'invitation-1' }) },
      invitationDelivery: { create: delivery },
      notification: { create: async (args: { data: { payload: unknown } }) => args.data },
      notificationOutbox: { create: async () => ({}) },
      auditLog: { create: async () => ({}) },
      center: { findFirst: async () => ({ name: 'Centre' }) },
    };
    const service = new InvitationService(
      {} as never,
      { hash: async () => 'hashed-secret' } as never,
      {} as never,
      { get: (key: string) => values[key] } as never,
    );
    return { service, tx, delivery, memberships };
  }

  it('creates an invited parent without a delivery key and does not expose a token', async () => {
    const { service, tx, delivery, memberships } = harness({});
    const result = await service.provision(tx as never, input);
    expect(memberships).toEqual(['INVITED']);
    expect(delivery).not.toHaveBeenCalled();
    expect(result).toMatchObject({ id: 'user-1', email: input.email, status: 'invited', delivery: 'pending' });
    expect(result).not.toHaveProperty('token');
    expect(result).not.toHaveProperty('setupToken');
    expect(JSON.stringify(result)).not.toContain('hashed-secret');
  });

  it('keeps failing closed when mail is configured without a delivery key', async () => {
    const { service, tx, delivery } = harness({ SMTP_HOST: '127.0.0.1' });
    await expect(service.provision(tx as never, input)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(delivery).not.toHaveBeenCalled();
  });

  it('seals the invitation when a delivery key is configured', async () => {
    const { service, tx, delivery } = harness({ INVITATION_DELIVERY_KEY: deliveryKey });
    const result = await service.provision(tx as never, input);
    expect(result).toMatchObject({ status: 'invited', delivery: 'pending' });
    expect(delivery).toHaveBeenCalledOnce();
    const sealed = delivery.mock.calls[0]?.[0].data.ciphertext;
    expect(sealed).toBeInstanceOf(Uint8Array);
    expect(sealed.byteLength).toBeGreaterThan(16);
  });
});
