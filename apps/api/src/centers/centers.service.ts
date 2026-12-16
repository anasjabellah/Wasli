import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { POLICY_VERSION, type RegisterCenterPayload } from '@wasli/validation';
import { randomBytes } from 'node:crypto';
import type { AuthContext } from '../auth/auth.types.js';
import { invitationBackoff, invitationFailureDisposition, maxInvitationAttempts, type InvitationFailureReason } from '../auth/invitation-delivery.js';
import { InvitationCipherError, openInvitationToken, parseInvitationDeliveryKey, sealInvitationToken } from '../auth/invitation-delivery-crypto.js';
import { buildVerificationUrl, deliverResetMessage, PasswordResetDeliveryError, type SmtpSettings } from '../auth/password-reset-mail.js';
import { PasswordService } from '../auth/password.service.js';
import { hashToken } from '../auth/token.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ResendLimiter } from './resend-limit.js';

const REVIEWABLE = ['PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SUSPENDED'] as const;
type CenterLifecycle = (typeof REVIEWABLE)[number];
const verificationTtlMs = 48 * 60 * 60 * 1000;
const accepted = { status: 'accepted' as const };

@Injectable()
export class CentersService {
  private readonly logger = new Logger(CentersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly config: ConfigService,
    private readonly resendLimits: ResendLimiter = ResendLimiter.development(),
  ) {}

  async register(input: RegisterCenterPayload): Promise<{ status: 'accepted' }> {
    const started = Date.now();
    const passwordHash = await this.passwords.hash(input.password);
    const key = this.deliveryReady();
    if (!key) {
      this.logger.warn('registration_not_sent:not_configured');
      return this.accepted(started);
    }
    const phone = compactPhone(input.centerPhone);
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    const queued = await this.prisma.withPlatformAccess(async (tx) => {
      if (await this.registrationTaken(tx, input.email, input.centerEmail, phone)) return false;
      try {
        const created = await tx.centerRegistrationIntent.create({
          data: {
            tokenHash: hashToken(token),
            adminEmail: input.email,
            centerEmail: input.centerEmail,
            centerPhone: phone,
            passwordHash,
            firstName: input.firstName,
            lastName: input.lastName,
            adminPhone: input.phone ?? null,
            centerName: input.centerName,
            city: input.city,
            addressLine: input.addressLine || null,
            policyVersion: POLICY_VERSION,
            acceptedAt: now,
            expiresAt: new Date(now.getTime() + verificationTtlMs),
            deliveryStatus: 'PENDING',
            attemptCount: 0,
            nextAttemptAt: now,
          },
          select: { id: true },
        });
        const sealed = sealInvitationToken(token, key, `registration:${created.id}`);
        await tx.centerRegistrationIntent.update({
          where: { id: created.id },
          data: {
            messageId: verificationMessageId(created.id),
            ciphertext: new Uint8Array(sealed.ciphertext),
            nonce: new Uint8Array(sealed.nonce),
          },
        });
        return true;
      } catch (error) {
        if (isUniqueViolation(error)) return false;
        throw error;
      }
    });
    if (!queued) this.logger.warn('registration_not_sent:duplicate');
    else this.logger.log('registration_queued');
    return this.accepted(started);
  }

  async verify(token: string): Promise<{ status: 'PENDING_APPROVAL' }> {
    const tokenHash = hashToken(token.trim());
    return this.prisma.withPlatformAccess(async (tx) => {
      const now = new Date();
      const claimed = await tx.centerRegistrationIntent.updateMany({
        where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException({ code: 'INVALID_VERIFICATION', message: 'Ce lien est invalide ou expiré.' });
      }
      const intent = await tx.centerRegistrationIntent.findUnique({ where: { tokenHash } });
      if (!intent) {
        throw new BadRequestException({ code: 'INVALID_VERIFICATION', message: 'Ce lien est invalide ou expiré.' });
      }
      const taken = await this.registrationTaken(tx, intent.adminEmail, intent.centerEmail, intent.centerPhone);
      if (taken) {
        throw new BadRequestException({ code: 'INVALID_VERIFICATION', message: 'Ce lien est invalide ou expiré.' });
      }
      const user = await tx.user.create({
        data: {
          email: intent.adminEmail,
          phone: intent.adminPhone,
          passwordHash: intent.passwordHash,
          firstName: intent.firstName,
          lastName: intent.lastName,
          locale: 'fr',
          status: 'ACTIVE',
        },
      });
      const center = await tx.center.create({
        data: {
          name: intent.centerName,
          slug: slugFor(intent.centerName),
          email: intent.centerEmail,
          phone: intent.centerPhone,
          city: intent.city,
          addressLine: intent.addressLine,
          status: 'PENDING_APPROVAL',
        },
      });
      await tx.centerSettings.create({ data: { centerId: center.id } });
      await tx.centerMembership.create({
        data: { centerId: center.id, userId: user.id, role: 'CENTER_ADMIN', status: 'ACTIVE' },
      });
      await tx.auditLog.create({
        data: {
          centerId: center.id,
          actorUserId: user.id,
          action: 'policy.accepted',
          entityType: 'center',
          entityId: center.id,
          metadata: { policyVersion: intent.policyVersion, acceptedAt: intent.acceptedAt.toISOString() },
        },
      });
      await tx.auditLog.create({
        data: {
          centerId: center.id,
          actorUserId: user.id,
          action: 'center.registered',
          entityType: 'center',
          entityId: center.id,
          metadata: { city: intent.city, emailVerified: true },
        },
      });
      return { status: 'PENDING_APPROVAL' as const };
    });
  }

  async resend(email: string): Promise<{ status: 'accepted' }> {
    const started = Date.now();
    const key = email.trim().toLowerCase();
    const decision = await this.resendLimits.consume(key);
    if (decision === 'limited') {
      this.logger.warn('resend_not_sent:limited');
      return this.accepted(started);
    }
    const ready = this.deliveryReady();
    if (!ready) {
      this.logger.warn('resend_not_sent:not_configured');
      return this.accepted(started);
    }
    const token = randomBytes(32).toString('base64url');
    const queued = await this.prisma.withPlatformAccess(async (tx) => {
      const intent = await tx.centerRegistrationIntent.findFirst({
        where: { adminEmail: key, usedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
      });
      if (!intent) return false;
      const sealed = sealInvitationToken(token, ready, `registration:${intent.id}`);
      await tx.centerRegistrationIntent.update({
        where: { id: intent.id },
        data: {
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + verificationTtlMs),
          messageId: verificationMessageId(intent.id),
          ciphertext: new Uint8Array(sealed.ciphertext),
          nonce: new Uint8Array(sealed.nonce),
          deliveryStatus: 'PENDING',
          attemptCount: 0,
          nextAttemptAt: new Date(),
          lastError: null,
        },
      });
      return true;
    });
    if (!queued) this.logger.warn('resend_not_sent:unknown');
    else this.logger.log('registration_queued');
    return this.accepted(started);
  }

  async processDue(now = new Date()): Promise<{ sent: number; retrying: number; failed: number; skipped: number }> {
    const due = await this.prisma.withPlatformAccess((tx) => tx.centerRegistrationIntent.findMany({
      where: {
        usedAt: null,
        deliveryStatus: 'PENDING',
        expiresAt: { gt: now },
        nextAttemptAt: { lte: now },
        attemptCount: { lt: maxInvitationAttempts },
        ciphertext: { not: null },
      },
      orderBy: [{ nextAttemptAt: 'asc' }, { createdAt: 'asc' }],
      take: 20,
    }));
    let sent = 0;
    let retrying = 0;
    let failed = 0;
    let skipped = 0;
    for (const job of due) {
      const claimed = await this.prisma.withPlatformAccess((tx) => tx.centerRegistrationIntent.updateMany({
        where: { id: job.id, deliveryStatus: 'PENDING', attemptCount: job.attemptCount, usedAt: null },
        data: { attemptCount: { increment: 1 }, nextAttemptAt: invitationBackoff(job.attemptCount + 1, now) },
      }));
      if (claimed.count !== 1) {
        skipped += 1;
        continue;
      }
      const attemptCount = job.attemptCount + 1;
      let token = '';
      try {
        const key = this.deliveryKey();
        const settings = this.mailSettings();
        const origin = this.verificationOrigin();
        if (!key || !job.ciphertext || !job.nonce) throw new InvitationCipherError('DECRYPT_FAILED');
        if (!settings) throw new PasswordResetDeliveryError('NOT_CONFIGURED');
        if (!origin) throw new PasswordResetDeliveryError('ORIGIN');
        token = openInvitationToken(
          { ciphertext: Buffer.from(job.ciphertext), nonce: Buffer.from(job.nonce) },
          key,
          `registration:${job.id}`,
        );
        const sentHash = hashToken(token);
        await this.sendVerification(job.adminEmail, token, origin, settings, job.messageId ?? verificationMessageId(job.id));
        token = '';
        const marked = await this.prisma.withPlatformAccess((tx) => tx.centerRegistrationIntent.updateMany({
          where: { id: job.id, tokenHash: sentHash, usedAt: null },
          data: { deliveryStatus: 'SENT', ciphertext: null, nonce: null, lastError: null },
        }));
        if (marked.count === 1) sent += 1;
        else skipped += 1;
      } catch (error) {
        token = '';
        const reason = deliveryReason(error);
        const disposition = invitationFailureDisposition(reason, attemptCount);
        if (disposition === 'permanent') {
          await this.stopDelivery(job.id, reason);
          failed += 1;
        } else if (disposition === 'hold') {
          await this.holdDelivery(job.id, job.attemptCount, now, reason);
          retrying += 1;
        } else {
          await this.rememberDeliveryRetry(job.id, reason);
          retrying += 1;
        }
      }
    }
    return { sent, retrying, failed, skipped };
  }

  async list(auth: AuthContext, status?: string) {
    this.assertPlatform(auth);
    const filter = this.parseStatus(status);
    const rows = await this.prisma.withPlatformAccess((tx) =>
      tx.center.findMany({
        where: { deletedAt: null, ...(filter ? { status: filter } : {}) },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          name: true,
          city: true,
          status: true,
          createdAt: true,
        },
      }),
    );
    return {
      items: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    };
  }

  async get(auth: AuthContext, centerId: string) {
    this.assertPlatform(auth);
    return this.prisma.withPlatformAccess(async (tx) => {
      const center = await tx.center.findFirst({
        where: { id: centerId, deletedAt: null },
        include: {
          memberships: {
            where: { role: 'CENTER_ADMIN', deletedAt: null },
            include: { user: true },
            take: 1,
          },
        },
      });
      if (!center) {
        throw new NotFoundException({ code: 'CENTER_NOT_FOUND', message: 'Centre introuvable.' });
      }
      const admin = center.memberships[0]?.user;
      const history = await tx.auditLog.findMany({
        where: {
          entityType: 'center',
          entityId: center.id,
          action: { in: ['center.registered', 'center.approved', 'center.rejected'] },
        },
        orderBy: { createdAt: 'asc' },
        take: 20,
      });
      return {
        id: center.id,
        name: center.name,
        city: center.city,
        email: center.email,
        phone: center.phone,
        addressLine: center.addressLine,
        status: center.status,
        rejectionReason: center.rejectionReason,
        createdAt: center.createdAt.toISOString(),
        reviewedAt: center.reviewedAt?.toISOString() ?? null,
        administrator: admin
          ? { firstName: admin.firstName, lastName: admin.lastName, email: admin.email, phone: admin.phone }
          : null,
        history: history.map((entry) => ({
          action: entry.action,
          createdAt: entry.createdAt.toISOString(),
          reason: reasonOf(entry.metadata),
        })),
      };
    });
  }

  async approve(auth: AuthContext, centerId: string): Promise<{ status: 'ACTIVE' }> {
    this.assertPlatform(auth);
    await this.review(auth, centerId, 'ACTIVE', null);
    return { status: 'ACTIVE' };
  }

  async reject(auth: AuthContext, centerId: string, reason: string): Promise<{ status: 'REJECTED' }> {
    this.assertPlatform(auth);
    await this.review(auth, centerId, 'REJECTED', reason);
    return { status: 'REJECTED' };
  }

  private async review(auth: AuthContext, centerId: string, status: 'ACTIVE' | 'REJECTED', reason: string | null): Promise<void> {
    await this.prisma.withPlatformAccess(async (tx) => {
      const center = await tx.center.findFirst({ where: { id: centerId, deletedAt: null } });
      if (!center) {
        throw new NotFoundException({ code: 'CENTER_NOT_FOUND', message: 'Centre introuvable.' });
      }
      if (center.status !== 'PENDING_APPROVAL') {
        throw new ConflictException({ code: 'CENTER_NOT_PENDING', message: 'Ce centre n’est plus en attente.' });
      }
      await tx.center.update({
        where: { id: center.id },
        data: {
          status,
          rejectionReason: reason,
          reviewedAt: new Date(),
          reviewedByUserId: auth.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          centerId: center.id,
          actorUserId: auth.userId,
          action: status === 'ACTIVE' ? 'center.approved' : 'center.rejected',
          entityType: 'center',
          entityId: center.id,
          metadata: reason ? { reason } : {},
        },
      });
    });
  }

  private mailSettings(): SmtpSettings | null {
    const host = this.config.get<string>('SMTP_HOST');
    const from = this.config.get<string>('SMTP_FROM');
    if (!host || !from) return null;
    const secure = this.config.get<SmtpSettings['secure']>('SMTP_SECURE') ?? 'starttls';
    return {
      host,
      port: this.config.get<number>('SMTP_PORT') ?? (secure === 'tls' ? 465 : 587),
      secure,
      user: this.config.get<string>('SMTP_USER'),
      password: this.config.get<string>('SMTP_PASSWORD'),
      from,
    };
  }

  private verificationOrigin(): string | null {
    const origin = this.config.get<string>('EMAIL_VERIFICATION_ORIGIN')?.trim();
    if (!origin) return null;
    try {
      buildVerificationUrl(origin, 'a'.repeat(32));
      return origin;
    } catch {
      return null;
    }
  }

  private deliveryReady(): Buffer | null {
    if (!this.mailSettings() || !this.verificationOrigin()) return null;
    return this.deliveryKey();
  }

  private deliveryKey(): Buffer | null {
    const raw = this.config.get<string>('INVITATION_DELIVERY_KEY');
    if (!raw || raw === this.config.get<string>('PIN_ENCRYPTION_KEY') || raw === this.config.get<string>('JWT_ACCESS_SECRET')) return null;
    return parseInvitationDeliveryKey(raw);
  }

  private async sendVerification(
    email: string,
    token: string,
    origin: string,
    settings: SmtpSettings,
    messageId: string,
  ): Promise<void> {
    await deliverResetMessage(settings, {
      to: email,
      resetUrl: buildVerificationUrl(origin, token),
      locale: 'fr',
      purpose: 'verification',
      messageId,
    });
  }

  private async holdDelivery(id: string, attemptCount: number, now: Date, reason: string): Promise<void> {
    this.logger.error(`registration_delivery_held:${safeDeliveryReason(reason)}`);
    await this.prisma.withPlatformAccess((tx) => tx.centerRegistrationIntent.update({
      where: { id },
      data: {
        deliveryStatus: 'PENDING',
        attemptCount,
        nextAttemptAt: invitationBackoff(attemptCount + 1, now),
        lastError: safeDeliveryReason(reason),
      },
    }));
  }

  private async rememberDeliveryRetry(id: string, reason: string): Promise<void> {
    this.logger.error(`registration_delivery_retry:${safeDeliveryReason(reason)}`);
    await this.prisma.withPlatformAccess((tx) => tx.centerRegistrationIntent.update({
      where: { id },
      data: { deliveryStatus: 'PENDING', lastError: safeDeliveryReason(reason) },
    }));
  }

  private async stopDelivery(id: string, reason: string): Promise<void> {
    this.logger.error(`registration_delivery_stopped:${safeDeliveryReason(reason)}`);
    await this.prisma.withPlatformAccess((tx) => tx.centerRegistrationIntent.deleteMany({
      where: { id, usedAt: null },
    }));
  }

  private async accepted(started: number): Promise<{ status: 'accepted' }> {
    // SMTP runs in the delivery worker. This floor only pads local work.
    const configured = this.config.get<number>('REGISTRATION_TIMING_FLOOR_MS');
    const floor = typeof configured === 'number' ? configured : 500;
    const remaining = floor - (Date.now() - started);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    return accepted;
  }

  private async registrationTaken(
    tx: Prisma.TransactionClient,
    adminEmail: string,
    centerEmail: string,
    phone: string,
  ): Promise<boolean> {
    const emailTaken = await tx.user.findFirst({
      where: { deletedAt: null, OR: [{ email: adminEmail }, { email: centerEmail }] },
      select: { id: true },
    });
    if (emailTaken) return true;
    const centerTaken = await tx.center.findFirst({
      where: { deletedAt: null, OR: [{ email: adminEmail }, { email: centerEmail }] },
      select: { id: true },
    });
    if (centerTaken) return true;
    const phones = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM centers
      WHERE deleted_at IS NULL
        AND phone IS NOT NULL
        AND regexp_replace(phone, '[[:space:]()-]', '', 'g') = ${phone}
      LIMIT 1
    `;
    return phones.length > 0;
  }

  private assertPlatform(auth: AuthContext): void {
    if (!auth.roles.includes('PLATFORM_ADMIN')) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Action non autorisée.' });
    }
  }

  private parseStatus(status?: string): CenterLifecycle | undefined {
    if (!status) return undefined;
    if ((REVIEWABLE as readonly string[]).includes(status)) return status as CenterLifecycle;
    throw new BadRequestException({ code: 'VALIDATION', message: 'Statut inconnu.' });
  }
}

function compactPhone(value: string): string {
  return value.replace(/[\s()-]/g, '');
}

function slugFor(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `${base || 'centre'}-${randomBytes(3).toString('hex')}`;
}

function reasonOf(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object' || !('reason' in metadata)) return null;
  const reason = (metadata as { reason?: unknown }).reason;
  return typeof reason === 'string' ? reason : null;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'P2002';
}

function verificationMessageId(intentId: string): string {
  return `<${intentId}@wasli.verify>`;
}

function deliveryReason(error: unknown): InvitationFailureReason {
  if (error instanceof InvitationCipherError) return 'DECRYPT_FAILED';
  if (error instanceof PasswordResetDeliveryError) return error.reason;
  return 'PROVIDER';
}

function safeDeliveryReason(reason: string): string {
  if (reason === 'RECIPIENT' || reason === 'PROVIDER' || reason === 'TIMEOUT' || reason === 'SUPERSEDED') return reason;
  if (reason === 'NOT_CONFIGURED' || reason === 'ORIGIN' || reason === 'DECRYPT_FAILED') return reason;
  return 'PROVIDER';
}
