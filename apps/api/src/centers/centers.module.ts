import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module.js';
import { TurnstileService } from '../auth/turnstile.service.js';
import { CenterRegistrationController, PlatformCentersController } from './centers.controller.js';
import { CentersService } from './centers.service.js';
import { RegistrationDeliveryWorker } from './registration-delivery.worker.js';
import { ResendLimiter } from './resend-limit.js';

@Module({
  imports: [AuthModule],
  controllers: [CenterRegistrationController, PlatformCentersController],
  providers: [
    CentersService,
    TurnstileService,
    RegistrationDeliveryWorker,
    {
      provide: ResendLimiter,
      useFactory: (config: ConfigService) => ResendLimiter.fromConfig(config),
      inject: [ConfigService],
    },
  ],
})
export class CentersModule {}
