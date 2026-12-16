import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { GoogleAuthService, GoogleTokenVerifier } from './google-auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { InvitationDeliveryWorker } from './invitation-delivery.worker.js';
import { InvitationNotifier, InvitationService } from './invitation.service.js';
import { PasswordResetNotifier, PasswordResetService } from './password-reset.service.js';
import { LoginGuard } from './login-throttle.js';
import { PasswordService } from './password.service.js';
import { TurnstileService } from './turnstile.service.js';
import { TokenService } from './token.service.js';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    TokenService,
    JwtAuthGuard,
    GoogleTokenVerifier,
    GoogleAuthService,
    PasswordResetNotifier,
    PasswordResetService,
    InvitationNotifier,
    InvitationService,
    InvitationDeliveryWorker,
    TurnstileService,
    {
      provide: LoginGuard,
      useFactory: (config: ConfigService) => LoginGuard.fromConfig(config),
      inject: [ConfigService],
    },
  ],
  exports: [AuthService, JwtAuthGuard, PasswordService, InvitationService],
})
export class AuthModule {}
