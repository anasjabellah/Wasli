import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvitationService } from './invitation.service.js';

@Injectable()
export class InvitationDeliveryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InvitationDeliveryWorker.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly invitations: InvitationService,
  ) {}

  onModuleInit(): void {
    if (process.env.VITEST || !this.config.get<string>('SMTP_HOST')) return;
    this.timer = setInterval(() => void this.tick(), 15_000);
    this.logger.log('Invitation delivery worker started');
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.invitations.processDue(new Date());
    } catch {
      this.logger.error('invitation delivery tick failed');
    } finally {
      this.running = false;
    }
  }
}
