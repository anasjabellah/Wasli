import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildInviteUrl, buildResetUrl, deliverResetMessage, PasswordResetDeliveryError, renderInviteMessage, renderResetMessage, type SmtpSettings } from './password-reset-mail.js';
import { PasswordResetNotifier } from './password-reset.service.js';

const token = 'reset-token-value-1234567890';
const settings: SmtpSettings = {
  host: '127.0.0.1',
  port: 2525,
  secure: 'plain',
  from: 'noreply@example.com',
};

function scripted(replies: string[]) {
  const sent: string[] = [];
  let index = 0;
  return {
    sent,
    connection: {
      write(data: string) {
        sent.push(data);
      },
      read: async () => replies[index++] ?? '999 unexpected\r\n',
      secure: async () => {
        throw new Error('secure was not expected');
      },
      close() {},
    },
  };
}

describe('password reset mail', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds an allowlisted reset link and rejects external origins', () => {
    expect(buildResetUrl('http://localhost:3000', token)).toBe(`http://localhost:3000/reset-password?token=${token}`);
    expect(buildResetUrl('https://wasli.example', token)).toBe(`https://wasli.example/reset-password?token=${token}`);
    expect(() => buildResetUrl('http://evil.example', token)).toThrow(PasswordResetDeliveryError);
    expect(() => buildResetUrl('https://wasli.example/phish', token)).toThrow(PasswordResetDeliveryError);
    expect(() => buildResetUrl('//evil.example', token)).toThrow(PasswordResetDeliveryError);
  });

  it('renders French and Arabic messages without a password', () => {
    const french = renderResetMessage('fr', 'https://wasli.example/reset-password?token=abc');
    const arabic = renderResetMessage('ar', 'https://wasli.example/reset-password?token=abc');
    expect(french.text).toContain('30 minutes');
    expect(arabic.text).toContain('30');
    expect(JSON.stringify([french, arabic])).not.toContain('secret-password');
  });

  it('renders French and Arabic invitations with the center, role, and acceptance link', () => {
    const inviteUrl = `http://localhost:3000/invite?token=${token}`;
    const french = renderInviteMessage('fr', inviteUrl, { centerName: 'Centre Atlas', roleLabel: 'parent' });
    const arabic = renderInviteMessage('ar', inviteUrl, { centerName: 'Centre Atlas', roleLabel: 'ولي' });
    expect(buildInviteUrl('http://localhost:3000', token)).toBe(inviteUrl);
    expect(french.text).toContain('Centre Atlas');
    expect(french.text).toContain('parent');
    expect(french.text).toContain(inviteUrl);
    expect(french.text).toContain('7 jours');
    expect(arabic.text).toContain('Centre Atlas');
    expect(arabic.text).toContain('ولي');
    expect(arabic.text).toContain(inviteUrl);
    expect(arabic.text).toContain('7');
    expect(JSON.stringify([french, arabic])).not.toContain('secret-password');
  });

  it('sends one invitation through a scripted SMTP sink', async () => {
    const transport = scripted(['220 ready\r\n', '250 ehlo\r\n', '250 mail\r\n', '250 rcpt\r\n', '354 go\r\n', '250 queued\r\n', '221 bye\r\n']);
    const inviteUrl = buildInviteUrl('http://localhost:3000', token);
    await deliverResetMessage(settings, {
      to: 'parent@example.com',
      resetUrl: inviteUrl,
      locale: 'ar',
      purpose: 'invitation',
      centerName: 'Centre Atlas',
      roleLabel: 'ولي',
    }, async () => transport.connection);
    const transcript = transport.sent.join('');
    expect(transcript).toContain(inviteUrl);
    expect(transcript).toContain('Centre Atlas');
    expect(transcript).toContain('ولي');
    expect(transcript.match(/MAIL FROM/g)).toHaveLength(1);
    expect(transcript).not.toContain('secret-password');
  });

  it('sends one message through a scripted SMTP sink', async () => {
    const transport = scripted(['220 ready\r\n', '250 ehlo\r\n', '250 mail\r\n', '250 rcpt\r\n', '354 go\r\n', '250 queued\r\n', '221 bye\r\n']);
    const resetUrl = buildResetUrl('http://localhost:3000', token);
    await deliverResetMessage(settings, { to: 'parent@example.com', resetUrl, locale: 'fr' }, async () => transport.connection);
    const transcript = transport.sent.join('');
    expect(transcript).toContain(resetUrl);
    expect(transcript).toContain('30 minutes');
    expect(transcript.match(/MAIL FROM/g)).toHaveLength(1);
    expect(transcript).not.toContain('SMTP_PASSWORD');
  });

  it('reports a provider recipient rejection without opening a second delivery', async () => {
    let opened = 0;
    const transport = scripted(['220 ready\r\n', '250 ehlo\r\n', '250 mail\r\n', '550 refused\r\n']);
    await expect(deliverResetMessage(settings, { to: 'parent@example.com', resetUrl: buildResetUrl('http://localhost:3000', token), locale: 'ar' }, async () => {
      opened += 1;
      return transport.connection;
    })).rejects.toMatchObject({ reason: 'RECIPIENT', message: 'PASSWORD_RESET_DELIVERY_FAILED' });
    expect(opened).toBe(1);
    expect(transport.sent.join('')).not.toContain(token);
  });

  it('rejects an invalid recipient before connecting', async () => {
    let opened = 0;
    await expect(deliverResetMessage(settings, { to: 'bad\r\nMAIL FROM:<a@b.c>', resetUrl: 'http://localhost:3000/reset-password?token=x', locale: 'fr' }, async () => {
      opened += 1;
      throw new Error('should not connect');
    })).rejects.toMatchObject({ reason: 'RECIPIENT' });
    expect(opened).toBe(0);
  });

  it('does not open a plaintext session to a remote host', async () => {
    await expect(deliverResetMessage(
      { ...settings, host: 'smtp.example.com', secure: 'plain' },
      { to: 'parent@example.com', resetUrl: buildResetUrl('https://wasli.example', token), locale: 'fr' },
    )).rejects.toMatchObject({ reason: 'PROVIDER' });
  });

  it('logs a sanitized skip or failure and never the reset token', async () => {
    const warnings: string[] = [];
    const errors: string[] = [];
    vi.spyOn(Logger.prototype, 'warn').mockImplementation((message) => {
      warnings.push(String(message));
    });
    vi.spyOn(Logger.prototype, 'error').mockImplementation((message) => {
      errors.push(String(message));
    });
    const silent = new PasswordResetNotifier({ get: () => undefined } as never);
    await silent.send('parent@example.com', token, 'fr');
    await silent.send('parent@example.com', token, 'ar');
    const failing = new PasswordResetNotifier({
      get: (key: string) => ({
        SMTP_HOST: '127.0.0.1',
        SMTP_FROM: 'noreply@example.com',
        PASSWORD_RESET_ORIGIN: 'http://evil.example',
        SMTP_SECURE: 'plain',
      }[key]),
    } as never);
    await failing.send('parent@example.com', token, 'fr');
    const logs = [...warnings, ...errors].join('\n');
    expect(warnings).toEqual(['password reset delivery skipped: not_configured']);
    expect(errors).toEqual(['password reset delivery failed: ORIGIN']);
    expect(logs).not.toContain(token);
    expect(logs).not.toContain('parent@example.com');
  });
});
