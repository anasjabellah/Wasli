import { ConflictException, ForbiddenException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RegisterParentWithGooglePayload } from '@wasli/validation';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthContext } from './auth.types.js';
import { AuthService } from './auth.service.js';
import { GoogleTokenError, assertGoogleNonce, verifyGoogleIdToken, type GoogleIdentityClaims } from './google-token.js';

type RequestMeta = { userAgent?: string; ip?: string };

@Injectable()
export class GoogleTokenVerifier {
  constructor(private readonly config: ConfigService) {}

  verify(token: string): Promise<GoogleIdentityClaims> {
    const audience = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (!audience) return Promise.reject(new GoogleTokenError('NOT_CONFIGURED'));
    return verifyGoogleIdToken(token, audience);
  }
}

@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly verifier: GoogleTokenVerifier,
    private readonly auth: AuthService,
  ) {}

  async signIn(credential: string, nonce: string | undefined, meta: RequestMeta) {
    const identity = await this.readIdentity(credential, nonce);
    const userId = await this.prisma.withPlatformAccess(async (tx) => {
      const linked = await tx.googleIdentity.findUnique({ where: { subject: identity.subject } });
      if (linked) return linked.userId;
      const user = await tx.user.findFirst({ where: { email: identity.email, deletedAt: null } });
      if (!user) {
        throw new UnauthorizedException({
          code: 'GOOGLE_ACCOUNT_NOT_FOUND',
          message: 'Aucun compte Wasli n’est associé à cette identité.',
        });
      }
      const current = await tx.googleIdentity.findUnique({ where: { userId: user.id } });
      if (current && current.subject !== identity.subject) {
        throw new ConflictException({
          code: 'GOOGLE_ACCOUNT_CONFLICT',
          message: 'Ce compte est déjà associé à une autre identité Google.',
        });
      }
      if (!current) {
        await tx.googleIdentity.create({
          data: { userId: user.id, subject: identity.subject, email: identity.email },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: user.id,
            action: 'auth.google_linked',
            entityType: 'user',
            entityId: user.id,
            metadata: { verifiedEmail: true },
          },
        });
      }
      return user.id;
    });
    return this.auth.establishSession(userId, meta, 'google');
  }

  async link(auth: AuthContext, credential: string, nonce: string | undefined): Promise<{ linked: true }> {
    const identity = await this.readIdentity(credential, nonce);
    if (identity.email !== auth.email.toLowerCase()) {
      throw new ForbiddenException({
        code: 'GOOGLE_EMAIL_MISMATCH',
        message: 'L’adresse Google ne correspond pas au compte connecté.',
      });
    }
    await this.prisma.withPlatformAccess(async (tx) => {
      const bySubject = await tx.googleIdentity.findUnique({ where: { subject: identity.subject } });
      if (bySubject && bySubject.userId !== auth.userId) {
        throw new ConflictException({
          code: 'GOOGLE_ALREADY_LINKED',
          message: 'Cette identité Google est déjà associée à un autre compte.',
        });
      }
      const byUser = await tx.googleIdentity.findUnique({ where: { userId: auth.userId } });
      if (byUser && byUser.subject !== identity.subject) {
        throw new ConflictException({
          code: 'GOOGLE_ACCOUNT_CONFLICT',
          message: 'Ce compte est déjà associé à une autre identité Google.',
        });
      }
      if (!byUser) {
        await tx.googleIdentity.create({
          data: { userId: auth.userId, subject: identity.subject, email: identity.email },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: auth.userId,
            action: 'auth.google_linked',
            entityType: 'user',
            entityId: auth.userId,
            metadata: { explicit: true },
          },
        });
      }
    });
    return { linked: true };
  }

  async registerParent(_input: RegisterParentWithGooglePayload, _nonce: string | undefined): Promise<{ status: 'registered' }> {
    throw new ForbiddenException({ code: 'REGISTRATION_CLOSED', message: 'Un centre doit vous inviter.' });
  }

  private async readIdentity(credential: string, nonce: string | undefined): Promise<GoogleIdentityClaims> {
    try {
      const identity = await this.verifier.verify(credential);
      assertGoogleNonce(identity, nonce);
      return identity;
    } catch (error) {
      throw googleFailure(error);
    }
  }
}

function googleFailure(error: unknown): UnauthorizedException | ForbiddenException | ServiceUnavailableException {
  const reason = error instanceof GoogleTokenError ? error.reason : 'MALFORMED';
  if (reason === 'NOT_CONFIGURED' || reason === 'KEYS_UNAVAILABLE') {
    return new ServiceUnavailableException({
      code: 'GOOGLE_NOT_CONFIGURED',
      message: 'La connexion Google n’est pas disponible.',
    });
  }
  if (reason === 'UNVERIFIED_EMAIL') {
    return new ForbiddenException({
      code: 'GOOGLE_EMAIL_UNVERIFIED',
      message: 'L’adresse Google doit être vérifiée.',
    });
  }
  if (reason === 'STATE') {
    return new UnauthorizedException({ code: 'GOOGLE_STATE_MISMATCH', message: 'La vérification Google a échoué.' });
  }
  return new UnauthorizedException({ code: 'GOOGLE_IDENTITY_INVALID', message: 'La vérification Google a échoué.' });
}
