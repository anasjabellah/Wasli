import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { PasswordService } from './password.service.js';
import { hashToken } from './token.service.js';
import { buildResetUrl, deliverResetMessage, PasswordResetDeliveryError, type ResetLocale, type SmtpSettings } from './password-reset-mail.js';

const resetTtlMs = 30 * 60 * 1000;

@Injectable()
export class PasswordResetNotifier {
  private readonly logger = new Logger(PasswordResetNotifier.name);
  private reportedSkip = false;

  constructor(private readonly config: ConfigService) {}

  async send(email: string, token: string, locale?: string | null): Promise<void> {
    const outcome = await this.deliver(email, token, locale === 'ar' ? 'ar' : 'fr');
    if (outcome === 'sent') return;
    if (outcome === 'skipped') {
      if (!this.reportedSkip) {
        this.reportedSkip = true;
        this.logger.warn('password reset delivery skipped: not_configured');
      }
      return;
    }
    this.logger.error(`password reset delivery failed: ${outcome}`);
  }

  private async deliver(email: string, token: string, locale: ResetLocale): Promise<'sent' | 'skipped' | PasswordResetDeliveryError['reason']> {
    const host = this.config.get<string>('SMTP_HOST');
    const from = this.config.get<string>('SMTP_FROM');
    const origin = this.config.get<string>('PASSWORD_RESET_ORIGIN');
    if (!host || !from || !origin) return 'skipped';
    try {
      const secure = this.config.get<SmtpSettings['secure']>('SMTP_SECURE') ?? 'starttls';
      const settings: SmtpSettings = {
        host,
        port: this.config.get<number>('SMTP_PORT') ?? (secure === 'tls' ? 465 : 587),
        secure,
        user: this.config.get<string>('SMTP_USER'),
        password: this.config.get<string>('SMTP_PASSWORD'),
        from,
      };
      await deliverResetMessage(settings, { to: email, resetUrl: buildResetUrl(origin, token), locale });
      return 'sent';
    } catch (error) {
      return error instanceof PasswordResetDeliveryError ? error.reason : 'PROVIDER';
    }
  }
}

@Injectable()
export class PasswordResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly notifier: PasswordResetNotifier,
  ) {}

  async request(email: string): Promise<{ status: 'accepted' }> {
    const normalized = email.trim().toLowerCase();
    const delivery = await this.prisma.withPlatformAccess(async (tx) => {
      const user = await tx.user.findFirst({
        where: { email: normalized, deletedAt: null, status: 'ACTIVE' },
        select: { id: true, email: true, locale: true },
      });
      if (!user) return null;
      const token = randomBytes(32).toString('base64url');
      const now = new Date();
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });
      await tx.passwordResetToken.create({
        data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(now.getTime() + resetTtlMs) },
      });
      return { email: user.email, token, locale: user.locale };
    });
    if (delivery) {
      try {
        await this.notifier.send(delivery.email, delivery.token, delivery.locale);
      } catch {
        // Delivery errors stay inside the notifier. The API response remains generic.
      }
    }
    return { status: 'accepted' };
  }

  async reset(token: string, password: string): Promise<{ status: 'reset' }> {
    const tokenHash = hashToken(token);
    const passwordHash = await this.passwords.hash(password);
    const updated = await this.prisma.withPlatformAccess(async (tx) => {
      const row = await tx.passwordResetToken.findUnique({ where: { tokenHash } });
      if (!row || row.usedAt || row.expiresAt <= new Date()) return false;
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash } });
      const now = new Date();
      await tx.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: now } });
      await tx.passwordResetToken.updateMany({
        where: { userId: row.userId, usedAt: null },
        data: { usedAt: now },
      });
      await tx.refreshToken.updateMany({
        where: { userId: row.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      return true;
    });
    if (!updated) {
      throw new BadRequestException({ code: 'INVALID_RESET_TOKEN', message: 'Ce lien de réinitialisation n’est pas valide.' });
    }
    return { status: 'reset' };
  }
}
