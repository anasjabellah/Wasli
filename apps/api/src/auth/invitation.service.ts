import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import type { AcceptInvitationPayload } from '@wasli/validation';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { InvitationCipherError, openInvitationToken, parseInvitationDeliveryKey, sealInvitationToken } from './invitation-delivery-crypto.js';
import { invitationBackoff, invitationFailureDisposition, invitationMessageId, maxInvitationAttempts, type InvitationFailureReason } from './invitation-delivery.js';
import { buildInviteUrl, deliverResetMessage, PasswordResetDeliveryError, type SmtpSettings } from './password-reset-mail.js';
import { PasswordService } from './password.service.js';
import { hashToken } from './token.service.js';

const inviteTtlMs = 7 * 24 * 60 * 60 * 1000;
const inviteRoles = ['PARENT', 'TEACHER', 'RECEPTION'] as const;
type InviteRole = (typeof inviteRoles)[number];
export type InvitationDelivery = 'pending';

const roleLabels: Record<'fr' | 'ar', Record<InviteRole, string>> = {
  fr: { PARENT: 'parent', TEACHER: 'enseignant', RECEPTION: 'accueil' },
  ar: { PARENT: 'ولي', TEACHER: 'معلم', RECEPTION: 'استقبال' },
};

export type InvitationProvisionInput = {
  centerId: string;
  actorUserId: string;
  role: InviteRole;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
};

@Injectable()
export class InvitationNotifier {
  private readonly logger = new Logger(InvitationNotifier.name);
  private reportedSkip = false;

  constructor(private readonly config: ConfigService) {}

  async deliver(input: {
    email: string;
    token: string;
    locale?: string | null;
    centerName: string;
    role: InviteRole;
    messageId: string;
  }): Promise<'sent' | InvitationFailureReason> {
    const host = this.config.get<string>('SMTP_HOST');
    const from = this.config.get<string>('SMTP_FROM');
    const origin = this.config.get<string>('PASSWORD_RESET_ORIGIN');
    if (!host || !from || !origin) {
      if (!this.reportedSkip) {
        this.reportedSkip = true;
        this.logger.warn('invitation delivery waiting: not_configured');
      }
      return 'NOT_CONFIGURED';
    }
    try {
      const secure = this.config.get<SmtpSettings['secure']>('SMTP_SECURE') ?? 'starttls';
      const locale = input.locale === 'ar' ? 'ar' : 'fr';
      const settings: SmtpSettings = {
        host,
        port: this.config.get<number>('SMTP_PORT') ?? (secure === 'tls' ? 465 : 587),
        secure,
        user: this.config.get<string>('SMTP_USER'),
        password: this.config.get<string>('SMTP_PASSWORD'),
        from,
      };
      await deliverResetMessage(settings, {
        to: input.email,
        resetUrl: buildInviteUrl(origin, input.token),
        locale,
        purpose: 'invitation',
        centerName: input.centerName,
        roleLabel: roleLabels[locale][input.role],
        messageId: input.messageId,
      });
      return 'sent';
    } catch (error) {
      const reason = error instanceof PasswordResetDeliveryError ? error.reason : 'PROVIDER';
      this.logger.error(`invitation delivery failed: ${reason}`);
      return reason;
    }
  }
}

@Injectable()
export class InvitationService {
  private readonly logger = new Logger(InvitationService.name);
  finalizeBarrier: (() => Promise<void>) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly notifier: InvitationNotifier,
    private readonly config: ConfigService,
  ) {}

  async provision(tx: Prisma.TransactionClient, input: InvitationProvisionInput) {
    if (!inviteRoles.includes(input.role)) {
      throw new BadRequestException({ code: 'VALIDATION', message: 'Rôle d’invitation invalide.' });
    }
    await tx.$queryRaw`SELECT id FROM users WHERE email = ${input.email} AND deleted_at IS NULL FOR UPDATE`;
    const account = await tx.user.findFirst({ where: { email: input.email, deletedAt: null } });
    if (account) {
      const otherCenter = await tx.centerMembership.findFirst({
        where: { userId: account.id, deletedAt: null, centerId: { not: input.centerId } },
        select: { id: true },
      });
      if (otherCenter) {
        throw new ConflictException({ code: 'MEMBERSHIP_EXISTS', message: 'Cet e-mail est déjà utilisé.' });
      }
      const sameRole = await tx.centerMembership.findFirst({
        where: { userId: account.id, centerId: input.centerId, role: input.role, deletedAt: null },
      });
      if (sameRole?.status === 'ACTIVE') {
        throw new ConflictException({ code: 'MEMBERSHIP_EXISTS', message: 'Ce compte est déjà rattaché au centre.' });
      }
      const activeHere = await tx.centerMembership.findFirst({
        where: { userId: account.id, centerId: input.centerId, deletedAt: null, status: 'ACTIVE' },
        select: { id: true },
      });
      if (activeHere && !sameRole) {
        await tx.centerMembership.create({
          data: { centerId: input.centerId, userId: account.id, role: input.role, status: 'ACTIVE' },
        });
        await tx.auditLog.create({
          data: {
            centerId: input.centerId,
            actorUserId: input.actorUserId,
            action: `${input.role.toLowerCase()}.created`,
            entityType: 'user',
            entityId: account.id,
            metadata: { linkedExisting: true },
          },
        });
        return { id: account.id, email: account.email, status: 'active' as const, linkedExisting: true };
      }
      if (!sameRole) {
        await tx.centerMembership.create({
          data: { centerId: input.centerId, userId: account.id, role: input.role, status: 'INVITED' },
        });
      }
      const delivery = await this.queueInvitation(tx, account.id, input);
      return { id: account.id, email: account.email, status: 'invited' as const, linkedExisting: true, ...delivery };
    }

    const passwordHash = await this.passwords.hash(randomBytes(32).toString('base64url'));
    const created = await tx.user.create({
      data: {
        email: input.email,
        phone: input.phone ?? null,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
        status: 'ACTIVE',
        locale: 'fr',
      },
    });
    await tx.centerMembership.create({
      data: { centerId: input.centerId, userId: created.id, role: input.role, status: 'INVITED' },
    });
    const delivery = await this.queueInvitation(tx, created.id, input);
    return { id: created.id, email: created.email, status: 'invited' as const, linkedExisting: false, ...delivery };
  }

  async revoke(tx: Prisma.TransactionClient, input: { centerId: string; actorUserId: string; invitationId: string }) {
    const row = await tx.centerInvitation.findFirst({
      where: { id: input.invitationId, centerId: input.centerId, usedAt: null, revokedAt: null },
    });
    if (!row) {
      throw new NotFoundException({ code: 'INVALID_INVITATION', message: 'Cette invitation n’est pas valide.' });
    }
    const now = new Date();
    const claimed = await tx.centerInvitation.updateMany({
      where: { id: row.id, usedAt: null, revokedAt: null },
      data: { revokedAt: now },
    });
    if (claimed.count !== 1) {
      throw new NotFoundException({ code: 'INVALID_INVITATION', message: 'Cette invitation n’est pas valide.' });
    }
    await tx.centerMembership.updateMany({
      where: { userId: row.userId, centerId: input.centerId, role: row.role, status: 'INVITED', deletedAt: null },
      data: { status: 'INACTIVE' },
    });
    await tx.auditLog.create({
      data: {
        centerId: input.centerId,
        actorUserId: input.actorUserId,
        action: 'invitation.revoked',
        entityType: 'center_invitation',
        entityId: row.id,
        metadata: { role: row.role },
      },
    });
    return { status: 'revoked' as const };
  }

  async preview(token: string): Promise<{ centerName: string; role: InviteRole }> {
    const row = await this.prisma.withPlatformAccess((tx) => this.openInvitation(tx, token));
    return { centerName: row.center.name, role: row.role };
  }

  async accept(input: AcceptInvitationPayload): Promise<{ status: 'active' }> {
    const passwordHash = await this.passwords.hash(input.password);
    const accepted = await this.prisma.withPlatformAccess(async (tx) => {
      const row = await this.openInvitation(tx, input.token);
      this.assertCenterOpen(row.center.status);
      const now = new Date();
      const claimed = await tx.centerInvitation.updateMany({
        where: { id: row.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException({ code: 'INVALID_INVITATION', message: 'Cette invitation n’est pas valide.' });
      }
      await tx.user.update({ where: { id: row.userId }, data: { passwordHash, status: 'ACTIVE' } });
      const memberships = await tx.centerMembership.updateMany({
        where: { userId: row.userId, centerId: row.centerId, role: row.role, deletedAt: null },
        data: { status: 'ACTIVE' },
      });
      if (memberships.count !== 1) {
        throw new BadRequestException({ code: 'INVALID_INVITATION', message: 'Cette invitation n’est pas valide.' });
      }
      await tx.centerInvitation.updateMany({
        where: { userId: row.userId, centerId: row.centerId, role: row.role, usedAt: null, revokedAt: null, id: { not: row.id } },
        data: { revokedAt: now },
      });
      await tx.auditLog.create({
        data: {
          centerId: row.centerId,
          actorUserId: row.userId,
          action: 'auth.invitation_accepted',
          entityType: 'center_invitation',
          entityId: row.id,
          metadata: { role: row.role },
        },
      });
      return true;
    });
    if (!accepted) throw new BadRequestException({ code: 'INVALID_INVITATION', message: 'Cette invitation n’est pas valide.' });
    return { status: 'active' };
  }

  // SMTP acceptance is at-least-once. A crash after the server accepts the message and before
  // finalization retries the same Message-ID. The provider is not assumed to suppress that duplicate.
  async processDue(now = new Date()): Promise<{ sent: number; retrying: number; failed: number; skipped: number }> {
    const due = await this.prisma.withPlatformAccess((tx) => tx.invitationDelivery.findMany({
      where: { status: 'PENDING', nextAttemptAt: { lte: now }, attemptCount: { lt: maxInvitationAttempts } },
      orderBy: [{ nextAttemptAt: 'asc' }, { createdAt: 'asc' }],
      take: 20,
      include: { invitation: true },
    }));
    let sent = 0;
    let retrying = 0;
    let failed = 0;
    let skipped = 0;
    for (const job of due) {
      const claimed = await this.prisma.withPlatformAccess((tx) => tx.invitationDelivery.updateMany({
        where: { id: job.id, status: 'PENDING', attemptCount: job.attemptCount },
        data: { attemptCount: { increment: 1 }, nextAttemptAt: invitationBackoff(job.attemptCount + 1, now) },
      }));
      if (claimed.count !== 1) {
        skipped += 1;
        continue;
      }
      const attemptCount = job.attemptCount + 1;
      if (
        job.invitation.revokedAt
        || job.invitation.usedAt
        || job.invitation.expiresAt <= now
        || job.invitation.deliveryState === 'FAILED'
      ) {
        await this.terminal(job.id, job.invitationId, 'SUPERSEDED', false);
        failed += 1;
        continue;
      }
      const role = inviteRoles.find((candidate) => candidate === job.role);
      if (!role) {
        await this.terminal(job.id, job.invitationId, 'PROVIDER', true);
        failed += 1;
        continue;
      }
      let token = '';
      try {
        const key = this.deliveryKey();
        if (!key || !job.ciphertext || !job.nonce) throw new InvitationCipherError('DECRYPT_FAILED');
        token = openInvitationToken(
          { ciphertext: Buffer.from(job.ciphertext), nonce: Buffer.from(job.nonce) },
          key,
          job.invitationId,
        );
      } catch {
        await this.hold(job.id, job.attemptCount, now, 'DECRYPT_FAILED');
        retrying += 1;
        continue;
      }
      const outcome = await this.notifier.deliver({
        email: job.recipientEmail,
        token,
        locale: job.locale,
        centerName: job.centerName,
        role,
        messageId: job.messageId,
      });
      token = '';
      if (outcome !== 'sent') {
        const disposition = invitationFailureDisposition(outcome, attemptCount);
        if (disposition === 'permanent') {
          await this.terminal(job.id, job.invitationId, outcome, true);
          failed += 1;
        } else if (disposition === 'hold') {
          await this.hold(job.id, job.attemptCount, now, outcome);
          retrying += 1;
        } else {
          await this.rememberRetry(job.id, outcome);
          retrying += 1;
        }
        continue;
      }
      try {
        await this.finalizeBarrier?.();
        await this.finalize(job.invitationId, job.id, job.invitation.userId, job.invitation.centerId, role);
        sent += 1;
      } catch {
        this.logger.error('invitation finalization pending');
        retrying += 1;
      }
    }
    return { sent, retrying, failed, skipped };
  }

  private deliveryKey(): Buffer | null {
    const raw = this.config.get<string>('INVITATION_DELIVERY_KEY');
    if (!raw || raw === this.config.get<string>('PIN_ENCRYPTION_KEY') || raw === this.config.get<string>('JWT_ACCESS_SECRET')) return null;
    return parseInvitationDeliveryKey(raw);
  }

  private async queueInvitation(tx: Prisma.TransactionClient, userId: string, input: InvitationProvisionInput) {
    const key = this.deliveryKey();
    if (!key && this.config.get<string>('SMTP_HOST')) {
      throw new ServiceUnavailableException({
        code: 'INVITATION_DELIVERY_UNAVAILABLE',
        message: 'L’envoi des invitations n’est pas configuré.',
      });
    }
    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    const created = await tx.centerInvitation.create({
      data: {
        centerId: input.centerId,
        userId,
        role: input.role,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + inviteTtlMs),
        deliveryState: 'PENDING',
      },
    });
    const [user, center] = await Promise.all([
      tx.user.findFirst({ where: { id: userId }, select: { locale: true, email: true } }),
      tx.center.findFirst({ where: { id: input.centerId, deletedAt: null }, select: { name: true } }),
    ]);
    if (key) {
      const sealed = sealInvitationToken(token, key, created.id);
      await tx.invitationDelivery.create({
        data: {
          invitationId: created.id,
          centerId: input.centerId,
          recipientEmail: user?.email ?? input.email,
          centerName: center?.name ?? '',
          role: input.role,
          locale: user?.locale === 'ar' ? 'ar' : 'fr',
          messageId: invitationMessageId(created.id),
          ciphertext: new Uint8Array(sealed.ciphertext),
          nonce: new Uint8Array(sealed.nonce),
        },
      });
    }
    await tx.notification.create({
      data: {
        centerId: input.centerId,
        userId,
        channel: 'IN_APP',
        status: 'DELIVERED',
        title: 'Invitation Wasli',
        body: 'Une invitation a été préparée. Le lien d’activation n’est pas conservé dans cette notification.',
        payload: { kind: 'invitation', role: input.role },
      },
    });
    const deliveryMode = this.config.get<string>('NOTIFICATION_DELIVERY') ?? 'off';
    if (deliveryMode === 'mock' || deliveryMode === 'webhook') {
      const external = await tx.notification.create({
        data: {
          centerId: input.centerId,
          userId,
          channel: 'PUSH',
          status: 'PENDING',
          title: 'Invitation Wasli',
          body: 'Une invitation est prête.',
          payload: { kind: 'invitation', role: input.role },
        },
      });
      await tx.notificationOutbox.create({ data: { centerId: input.centerId, notificationId: external.id } });
    }
    await tx.auditLog.create({
      data: {
        centerId: input.centerId,
        actorUserId: input.actorUserId,
        action: `${input.role.toLowerCase()}.created`,
        entityType: 'user',
        entityId: userId,
        metadata: { role: input.role, invitation: true },
      },
    });
    await tx.auditLog.create({
      data: {
        centerId: input.centerId,
        actorUserId: input.actorUserId,
        action: 'auth.invitation_created',
        entityType: 'user',
        entityId: userId,
        metadata: { role: input.role },
      },
    });
    return { delivery: 'pending' as const };
  }

  private async hold(jobId: string, attemptCount: number, now: Date, reason: InvitationFailureReason): Promise<void> {
    this.logger.error(`invitation delivery held: ${reason}`);
    await this.prisma.withPlatformAccess((tx) => tx.invitationDelivery.update({
      where: { id: jobId },
      data: { status: 'PENDING', attemptCount, nextAttemptAt: invitationBackoff(attemptCount + 1, now), lastError: reason },
    }));
  }

  private async rememberRetry(jobId: string, reason: InvitationFailureReason): Promise<void> {
    await this.prisma.withPlatformAccess((tx) => tx.invitationDelivery.update({
      where: { id: jobId },
      data: { status: 'PENDING', lastError: reason },
    }));
  }

  private async terminal(jobId: string, invitationId: string, reason: string, revokeUndelivered: boolean): Promise<void> {
    const lastError = ['RECIPIENT', 'PROVIDER', 'TIMEOUT', 'SUPERSEDED'].includes(reason) ? reason : 'PROVIDER';
    this.logger.error(`invitation delivery stopped: ${lastError}`);
    await this.prisma.withPlatformAccess(async (tx) => {
      await tx.invitationDelivery.update({
        where: { id: jobId },
        data: { status: 'FAILED', ciphertext: null, nonce: null, lastError },
      });
      if (!revokeUndelivered) return;
      await tx.centerInvitation.updateMany({
        where: { id: invitationId, deliveryState: 'PENDING', usedAt: null, revokedAt: null },
        data: { deliveryState: 'FAILED', revokedAt: new Date() },
      });
    });
  }

  private async finalize(invitationId: string, jobId: string, userId: string, centerId: string, role: InviteRole): Promise<void> {
    const now = new Date();
    await this.prisma.withPlatformAccess(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM center_invitations
        WHERE user_id = ${userId}::uuid AND center_id = ${centerId}::uuid AND role = ${role}::"MembershipRole"
        FOR UPDATE
      `;
      const [invitation, job] = await Promise.all([
        tx.centerInvitation.findUnique({ where: { id: invitationId } }),
        tx.invitationDelivery.findUnique({ where: { id: jobId } }),
      ]);
      if (!invitation || !job || job.status === 'SENT') return;
      if (invitation.revokedAt || invitation.deliveryState === 'FAILED') {
        await tx.invitationDelivery.update({
          where: { id: jobId },
          data: { status: 'FAILED', ciphertext: null, nonce: null, lastError: 'SUPERSEDED' },
        });
        return;
      }
      await tx.invitationDelivery.update({
        where: { id: jobId },
        data: { status: 'SENT', ciphertext: null, nonce: null, lastError: null },
      });
      if (invitation.deliveryState !== 'DELIVERED') {
        await tx.centerInvitation.update({
          where: { id: invitationId },
          data: { deliveryState: 'DELIVERED', deliveredAt: now },
        });
      }
      await tx.centerInvitation.updateMany({
        where: {
          userId,
          centerId,
          role,
          usedAt: null,
          revokedAt: null,
          deliveryState: 'DELIVERED',
          id: { not: invitationId },
        },
        data: { revokedAt: now },
      });
    });
  }

  private async openInvitation(tx: Prisma.TransactionClient, token: string) {
    const row = await tx.centerInvitation.findUnique({
      where: { tokenHash: hashToken(token.trim()) },
      include: { center: true },
    });
    if (
      !row
      || row.usedAt
      || row.revokedAt
      || row.expiresAt <= new Date()
      || row.deliveryState === 'FAILED'
      || !inviteRoles.includes(row.role as InviteRole)
    ) {
      throw new BadRequestException({ code: 'INVALID_INVITATION', message: 'Cette invitation n’est pas valide.' });
    }
    if (row.center.deletedAt) {
      throw new BadRequestException({ code: 'INVALID_INVITATION', message: 'Cette invitation n’est pas valide.' });
    }
    return { ...row, role: row.role as InviteRole };
  }

  private assertCenterOpen(status: string): void {
    if (status === 'ACTIVE') return;
    if (status === 'PENDING_APPROVAL') {
      throw new ForbiddenException({ code: 'CENTER_PENDING', message: 'Votre centre est en attente d’approbation.' });
    }
    if (status === 'REJECTED') {
      throw new ForbiddenException({ code: 'CENTER_REJECTED', message: 'L’inscription du centre a été refusée.' });
    }
    throw new ForbiddenException({ code: 'CENTER_SUSPENDED', message: 'Ce centre est suspendu.' });
  }
}
