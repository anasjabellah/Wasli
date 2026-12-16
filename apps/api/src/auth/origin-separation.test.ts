import net from 'node:net';
import { describe, expect, it } from 'vitest';
import { PasswordResetNotifier } from './password-reset.service.js';

const token = 'a'.repeat(32);

function config(values: Record<string, string | undefined>) {
  return { get: (key: string) => values[key] };
}

async function sink(): Promise<{ port: number; messages: string[]; close: () => Promise<void> }> {
  const messages: string[] = [];
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => {
      let buffer = '';
      let collecting = false;
      socket.write('220 sink ready\r\n');
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let progressed = true;
        while (progressed) {
          progressed = false;
          const end = buffer.indexOf('\r\n');
          if (collecting) {
            const dataEnd = buffer.indexOf('\r\n.\r\n');
            if (dataEnd < 0) return;
            messages.push(buffer.slice(0, dataEnd));
            buffer = buffer.slice(dataEnd + 5);
            collecting = false;
            socket.write('250 queued\r\n');
            progressed = true;
            continue;
          }
          if (end < 0) return;
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          progressed = true;
          if (line.toUpperCase() === 'DATA') {
            collecting = true;
            socket.write('354 go\r\n');
          } else if (line.toUpperCase() === 'QUIT') {
            socket.write('221 bye\r\n');
            socket.end();
          } else socket.write('250 ok\r\n');
        }
      });
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('SMTP sink did not bind'));
        return;
      }
      resolve({
        port: address.port,
        messages,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

describe('mail origin separation', () => {
  it('sends a password reset from PASSWORD_RESET_ORIGIN and ignores the verification origin', async () => {
    const mail = await sink();
    try {
      const skipped = new PasswordResetNotifier(config({
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(mail.port),
        SMTP_FROM: 'noreply@example.com',
        SMTP_SECURE: 'plain',
        EMAIL_VERIFICATION_ORIGIN: 'http://127.0.0.1:3000',
      }) as never);
      await skipped.send('parent@example.com', token, 'fr');
      expect(mail.messages).toHaveLength(0);

      const sent = new PasswordResetNotifier(config({
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: String(mail.port),
        SMTP_FROM: 'noreply@example.com',
        SMTP_SECURE: 'plain',
        PASSWORD_RESET_ORIGIN: 'http://localhost:3000',
        EMAIL_VERIFICATION_ORIGIN: 'http://127.0.0.1:3000',
      }) as never);
      await sent.send('parent@example.com', token, 'fr');
      expect(mail.messages.at(-1)).toContain('http://localhost:3000/reset-password?token=');
      expect(mail.messages.at(-1)).not.toContain('http://127.0.0.1:3000');
    } finally {
      await mail.close();
    }
  });
});
