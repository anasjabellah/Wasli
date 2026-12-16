import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type {
  ForgotPasswordPayload,
  GoogleCredentialPayload,
  LoginPayload,
  RefreshSessionPayload,
  AcceptInvitationPayload,
  InvitationPreviewPayload,
  RegisterParentPayload,
  RegisterParentWithGooglePayload,
  ResetPasswordPayload,
} from '@wasli/validation';
import {
  acceptInvitationSchema,
  forgotPasswordSchema,
  googleCredentialSchema,
  invitationPreviewSchema,
  loginSchema,
  logoutSchema,
  refreshSessionSchema,
  registerParentSchema,
  registerParentWithGoogleSchema,
  resetPasswordSchema,
} from '@wasli/validation';
import type { Request } from 'express';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { AuthService } from './auth.service.js';
import { GoogleAuthService } from './google-auth.service.js';
import { InvitationService } from './invitation.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { toProfile } from './auth.types.js';
import { CurrentAuth } from './current-auth.decorator.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { TurnstileService } from './turnstile.service.js';
import { clientIp } from './client-ip.js';
import type { AuthContext } from './auth.types.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleAuthService,
    private readonly resets: PasswordResetService,
    private readonly invitations: InvitationService,
    private readonly turnstile: TurnstileService,
    private readonly config: ConfigService,
  ) {}

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async login(@Body(new ZodBodyPipe(loginSchema)) body: LoginPayload, @Req() request: Request) {
    const meta = this.requestMeta(request);
    await this.turnstile.assertValid(body.turnstileToken, meta.ip, 'login');
    return this.auth.login(body.identifier, body.password, meta);
  }

  @Post('mobile/login')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async mobileLogin(@Body(new ZodBodyPipe(loginSchema)) body: LoginPayload, @Req() request: Request) {
    const meta = this.requestMeta(request);
    await this.turnstile.assertValid(body.turnstileToken, meta.ip, 'mobile_login');
    return this.auth.login(body.identifier, body.password, meta);
  }

  @Post('register/parent')
  @HttpCode(201)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  registerParent(@Body(new ZodBodyPipe(registerParentSchema)) body: RegisterParentPayload) {
    return this.auth.registerParent(body);
  }

  @Post('google')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  googleSignIn(@Body(new ZodBodyPipe(googleCredentialSchema)) body: GoogleCredentialPayload, @Req() request: Request) {
    return this.google.signIn(body.credential, body.nonce, this.requestMeta(request));
  }

  @Post('google/link')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  linkGoogle(@CurrentAuth() auth: AuthContext, @Body(new ZodBodyPipe(googleCredentialSchema)) body: GoogleCredentialPayload) {
    return this.google.link(auth, body.credential, body.nonce);
  }

  @Post('google/register/parent')
  @HttpCode(201)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  registerParentWithGoogle(@Body(new ZodBodyPipe(registerParentWithGoogleSchema)) body: RegisterParentWithGooglePayload) {
    return this.google.registerParent(body, body.nonce);
  }

  @Post('invitations/preview')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  previewInvitation(@Body(new ZodBodyPipe(invitationPreviewSchema)) body: InvitationPreviewPayload) {
    return this.invitations.preview(body.token);
  }

  @Post('invitations/accept')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  acceptInvitation(@Body(new ZodBodyPipe(acceptInvitationSchema)) body: AcceptInvitationPayload) {
    return this.invitations.accept(body);
  }

  @Post('password/forgot')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  forgotPassword(@Body(new ZodBodyPipe(forgotPasswordSchema)) body: ForgotPasswordPayload) {
    return this.resets.request(body.email);
  }

  @Post('password/reset')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  resetPassword(@Body(new ZodBodyPipe(resetPasswordSchema)) body: ResetPasswordPayload) {
    return this.resets.reset(body.token, body.password);
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body(new ZodBodyPipe(refreshSessionSchema)) body: RefreshSessionPayload, @Req() request: Request) {
    return this.auth.refresh(body.refreshToken, this.requestMeta(request));
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Body(new ZodBodyPipe(logoutSchema)) body: RefreshSessionPayload): Promise<void> {
    await this.auth.logout(body.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  me(@CurrentAuth() auth: AuthContext) {
    return { user: toProfile(auth) };
  }

  private address(request: Request): string | undefined {
    return clientIp(request, this.config.get<number>('TRUSTED_PROXY_HOPS') ?? 0);
  }

  private requestMeta(request: Request): { userAgent?: string; ip?: string } {
    return {
      userAgent: request.header('user-agent') ?? undefined,
      ip: this.address(request),
    };
  }
}
