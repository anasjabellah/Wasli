import { connect as connectTcp } from 'node:net';
import { connect as connectTls, type TLSSocket } from 'node:tls';

const resetPath = '/reset-password';

export type ResetLocale = 'fr' | 'ar';

export type SmtpSettings = {
  host: string;
  port: number;
  secure: 'starttls' | 'tls' | 'plain';
  user?: string;
  password?: string;
  from: string;
};

export type ResetMessage = {
  to: string;
  resetUrl: string;
  locale: ResetLocale;
  purpose?: 'reset' | 'invitation' | 'verification';
  centerName?: string;
  roleLabel?: string;
  messageId?: string;
};

type SmtpConnection = {
  write(data: string): void;
  read(): Promise<string>;
  secure(): Promise<SmtpConnection>;
  close(): void;
};

export class PasswordResetDeliveryError extends Error {
  constructor(readonly reason: 'NOT_CONFIGURED' | 'ORIGIN' | 'RECIPIENT' | 'PROVIDER' | 'TIMEOUT') {
    super('PASSWORD_RESET_DELIVERY_FAILED');
  }
}

export function buildResetUrl(origin: string, token: string): string {
  if (token.length < 20 || /[\r\n\s]/.test(token)) throw new PasswordResetDeliveryError('ORIGIN');
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new PasswordResetDeliveryError('ORIGIN');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  const pathless = url.pathname === '/' || url.pathname === '';
  if (url.username || url.password || url.search || url.hash || !pathless) throw new PasswordResetDeliveryError('ORIGIN');
  if (url.protocol === 'http:' && !local) throw new PasswordResetDeliveryError('ORIGIN');
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new PasswordResetDeliveryError('ORIGIN');
  const reset = new URL(resetPath, url.origin);
  reset.searchParams.set('token', token);
  return reset.toString();
}

export function buildInviteUrl(origin: string, token: string): string {
  return buildResetUrl(origin, token).replace(`${resetPath}?`, '/invite?');
}

export function buildVerificationUrl(origin: string, token: string): string {
  return buildResetUrl(origin, token).replace(`${resetPath}?`, '/register/verify?');
}

export function renderVerificationMessage(locale: ResetLocale, verifyUrl: string): { subject: string; text: string } {
  if (locale === 'ar') {
    return {
      subject: 'تأكيد بريد Wasli',
      text: `أكّد هذا العنوان قبل أن يدخل المركز مسار الموافقة:\n${verifyUrl}\n\nتنتهي صلاحية الرابط خلال 48 ساعة ويُستخدم مرة واحدة.`,
    };
  }
  return {
    subject: 'Confirmez votre e-mail Wasli',
    text: `Confirmez cette adresse avant que le centre entre dans le parcours d’approbation :\n${verifyUrl}\n\nLe lien expire dans 48 heures et ne peut être utilisé qu’une fois.`,
  };
}

export function renderInviteMessage(
  locale: ResetLocale,
  inviteUrl: string,
  details: { centerName: string; roleLabel: string },
): { subject: string; text: string } {
  const centerName = details.centerName.replace(/[\r\n]/g, ' ').trim().slice(0, 120);
  const roleLabel = details.roleLabel.replace(/[\r\n]/g, ' ').trim().slice(0, 40);
  if (locale === 'ar') {
    return {
      subject: 'دعوة Wasli',
      text: `يدعوك مركز ${centerName} بدور ${roleLabel}.\nاستخدم هذا الرابط لاختيار كلمة السر وتفعيل الحساب:\n${inviteUrl}\n\nتنتهي صلاحية الرابط خلال 7 أيام ويُستخدم مرة واحدة.`,
    };
  }
  return {
    subject: 'Invitation Wasli',
    text: `Le centre ${centerName} vous invite en tant que ${roleLabel}.\nUtilisez ce lien pour choisir votre mot de passe et activer le compte :\n${inviteUrl}\n\nLe lien expire dans 7 jours et ne peut être utilisé qu’une fois.`,
  };
}

export function renderResetMessage(locale: ResetLocale, resetUrl: string): { subject: string; text: string } {
  if (locale === 'ar') {
    return {
      subject: 'إعادة تعيين كلمة مرور Wasli',
      text: `استخدم هذا الرابط لاختيار كلمة مرور جديدة:\n${resetUrl}\n\nتنتهي صلاحية الرابط خلال 30 دقيقة ويُستخدم مرة واحدة.`,
    };
  }
  return {
    subject: 'Réinitialiser votre mot de passe Wasli',
    text: `Utilisez ce lien pour choisir un nouveau mot de passe :\n${resetUrl}\n\nLe lien expire dans 30 minutes et ne peut être utilisé qu’une fois.`,
  };
}

export function assertMailbox(value: string): void {
  if (/[\r\n]/.test(value) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new PasswordResetDeliveryError('RECIPIENT');
  }
}

export async function deliverResetMessage(
  settings: SmtpSettings,
  message: ResetMessage,
  open: (settings: SmtpSettings) => Promise<SmtpConnection> = openSmtpConnection,
): Promise<void> {
  assertMailbox(message.to);
  assertMailbox(settings.from);
  if (/[\r\n]/.test(settings.host)) throw new PasswordResetDeliveryError('PROVIDER');
  if (message.purpose === 'invitation' && (!message.centerName?.trim() || !message.roleLabel?.trim())) {
    throw new PasswordResetDeliveryError('ORIGIN');
  }
  const rendered = message.purpose === 'invitation'
    ? renderInviteMessage(message.locale, message.resetUrl, { centerName: message.centerName ?? '', roleLabel: message.roleLabel ?? '' })
    : message.purpose === 'verification'
      ? renderVerificationMessage(message.locale, message.resetUrl)
      : renderResetMessage(message.locale, message.resetUrl);
  if (message.messageId && !/^<[A-Za-z0-9._@-]+>$/.test(message.messageId)) throw new PasswordResetDeliveryError('PROVIDER');
  const body = [
    `From: ${settings.from}`,
    `To: ${message.to}`,
    `Subject: ${encodeHeader(rendered.subject)}`,
    ...(message.messageId ? [`Message-ID: ${message.messageId}`] : []),
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    ...rendered.text.split('\n').map((line) => (line.startsWith('.') ? `.${line}` : line)),
  ].join('\r\n');
  let connection: SmtpConnection | null = null;
  try {
    connection = await open(settings);
    await expectCode(connection, 220);
    await command(connection, 'EHLO wasli.local', 250);
    if (settings.secure === 'starttls') {
      await command(connection, 'STARTTLS', 220);
      connection = await connection.secure();
      await command(connection, 'EHLO wasli.local', 250);
    }
    if (settings.user) {
      const secret = Buffer.from(`\u0000${settings.user}\u0000${settings.password ?? ''}`, 'utf8').toString('base64');
      await command(connection, `AUTH PLAIN ${secret}`, 235);
    }
    await command(connection, `MAIL FROM:<${settings.from}>`, 250);
    await command(connection, `RCPT TO:<${message.to}>`, 250);
    await command(connection, 'DATA', 354);
    await command(connection, `${body}\r\n.`, 250);
    try {
      await command(connection, 'QUIT', 221);
    } catch {
      // The message was already accepted. Closing the session must not invalidate it.
    }
  } catch (error) {
    if (error instanceof PasswordResetDeliveryError) throw error;
    throw new PasswordResetDeliveryError('PROVIDER');
  } finally {
    connection?.close();
  }
}

function encodeHeader(value: string): string {
  if (/[\r\n]/.test(value)) throw new PasswordResetDeliveryError('PROVIDER');
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

async function command(connection: SmtpConnection, line: string, expected: number): Promise<void> {
  connection.write(`${line}\r\n`);
  await expectCode(connection, expected);
}

async function expectCode(connection: SmtpConnection, expected: number): Promise<void> {
  const response = await connection.read();
  const line = response.split(/\r?\n/).filter(Boolean).at(-1) ?? '';
  const code = Number(line.slice(0, 3));
  if (code !== expected) throw new PasswordResetDeliveryError(code === 550 ? 'RECIPIENT' : 'PROVIDER');
}

function openSmtpConnection(settings: SmtpSettings): Promise<SmtpConnection> {
  const local = settings.host === 'localhost' || settings.host === '127.0.0.1';
  if (settings.secure === 'plain' && !local) return Promise.reject(new PasswordResetDeliveryError('PROVIDER'));
  const socket = settings.secure === 'tls'
    ? connectTls({ host: settings.host, port: settings.port, servername: settings.host })
    : connectTcp({ host: settings.host, port: settings.port });
  return Promise.resolve(wrapSocket(socket, settings.host));
}

function wrapSocket(socket: TLSSocket | ReturnType<typeof connectTcp>, servername: string): SmtpConnection {
  let pending = '';
  const waiters: Array<(chunk: string) => void> = [];
  socket.setTimeout(10_000);
  socket.on('timeout', () => socket.destroy(new Error('SMTP_TIMEOUT')));
  socket.on('data', (chunk: Buffer) => {
    pending += chunk.toString('utf8');
    const match = pending.match(/([\s\S]*?\d{3} [^\r\n]*\r\n)/);
    if (!match?.[1]) return;
    pending = pending.slice(match[1].length);
    waiters.shift()?.(match[1]);
  });
  return {
    write(data: string) {
      socket.write(data);
    },
    read() {
      if (pending.match(/\d{3} /)) {
        const match = pending.match(/([\s\S]*?\d{3} [^\r\n]*\r\n)/);
        if (match?.[1]) {
          pending = pending.slice(match[1].length);
          return Promise.resolve(match[1]);
        }
      }
      return new Promise((resolve, reject) => {
        waiters.push(resolve);
        socket.once('error', () => reject(new PasswordResetDeliveryError('TIMEOUT')));
      });
    },
    secure() {
      return new Promise((resolve, reject) => {
        const secureSocket = connectTls({ socket, servername });
        secureSocket.once('secureConnect', () => resolve(wrapSocket(secureSocket, servername)));
        secureSocket.once('error', () => reject(new PasswordResetDeliveryError('PROVIDER')));
      });
    },
    close() {
      socket.end();
    },
  };
}
