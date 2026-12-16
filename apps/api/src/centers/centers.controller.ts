import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { RegisterCenterPayload, RejectCenterPayload, ResendCenterRegistrationPayload, VerifyCenterRegistrationPayload } from '@wasli/validation';
import { registerCenterSchema, rejectCenterSchema, resendCenterRegistrationSchema, verifyCenterRegistrationSchema } from '@wasli/validation';
import type { Request } from 'express';
import type { AuthContext } from '../auth/auth.types.js';
import { CurrentAuth } from '../auth/current-auth.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { clientIp } from '../auth/client-ip.js';
import { TurnstileService } from '../auth/turnstile.service.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { CentersService } from './centers.service.js';

@ApiTags('centers')
@Controller('centers')
export class CenterRegistrationController {
  constructor(
    private readonly centers: CentersService,
    private readonly turnstile: TurnstileService,
    private readonly config: ConfigService,
  ) {}

  @Post('registrations')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async register(@Body(new ZodBodyPipe(registerCenterSchema)) body: RegisterCenterPayload, @Req() request: Request) {
    await this.turnstile.assertValid(body.turnstileToken, this.address(request), 'register');
    return this.centers.register(body);
  }

  @Post('registrations/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  verify(@Body(new ZodBodyPipe(verifyCenterRegistrationSchema)) body: VerifyCenterRegistrationPayload) {
    return this.centers.verify(body.token);
  }

  @Post('registrations/resend')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async resend(@Body(new ZodBodyPipe(resendCenterRegistrationSchema)) body: ResendCenterRegistrationPayload, @Req() request: Request) {
    await this.turnstile.assertValid(body.turnstileToken, this.address(request), 'register');
    return this.centers.resend(body.email);
  }

  private address(request: Request): string | undefined {
    return clientIp(request, this.config.get<number>('TRUSTED_PROXY_HOPS') ?? 0);
  }
}

@ApiTags('platform-centers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('platform/centers')
export class PlatformCentersController {
  constructor(private readonly centers: CentersService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext, @Query('status') status?: string) {
    return this.centers.list(auth, status);
  }

  @Get(':id')
  get(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.centers.get(auth, id);
  }

  @Post(':id/approve')
  approve(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.centers.approve(auth, id);
  }

  @Post(':id/reject')
  reject(
    @CurrentAuth() auth: AuthContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(rejectCenterSchema)) body: RejectCenterPayload,
  ) {
    return this.centers.reject(auth, id, body.reason);
  }
}
