import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CentersService } from './centers.service.js';

@Injectable()
export class RegistrationDeliveryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RegistrationDeliveryWorker.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly centers: CentersService,
  ) {}

  onModuleInit(): void {
    if (process.env.VITEST || !this.config.get<string>('SMTP_HOST')) return;
    this.timer = setInterval(() => void this.tick(), 15_000);
    this.logger.log('Registration delivery worker started');
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.centers.processDue(new Date());
    } catch {
      this.logger.error('registration delivery tick failed');
    } finally {
      this.running = false;
    }
  }
}
