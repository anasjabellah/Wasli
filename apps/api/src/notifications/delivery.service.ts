import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service.js';
import { processOutbox, type PushTransport } from './outbox-delivery.js';
import { createOutboxStore } from './outbox-store.js';
import { MockPushTransport, WebhookPushTransport } from './webhook-transport.js';

@Injectable()
export class DeliveryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeliveryService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private transport: PushTransport | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    const mode = this.config.get<string>('NOTIFICATION_DELIVERY') ?? 'off';
    if (mode === 'off') return;
    if (mode === 'mock') {
      this.transport = new MockPushTransport();
    } else if (mode === 'webhook') {
      this.transport = new WebhookPushTransport(
        this.config.getOrThrow<string>('NOTIFICATION_WEBHOOK_URL'),
        this.config.getOrThrow<string>('NOTIFICATION_WEBHOOK_TOKEN'),
        fetch,
        this.config.get<number>('NOTIFICATION_WEBHOOK_TIMEOUT_MS') ?? 10_000,
      );
    } else {
      return;
    }
    this.timer = setInterval(() => void this.tick(), 15_000);
    this.logger.log(`External notification delivery is ${mode}`);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (!this.transport || this.running) return;
    this.running = true;
    try {
      await processOutbox(createOutboxStore(this.prisma), this.transport, new Date());
    } catch {
      this.logger.error('Outbox delivery tick failed');
    } finally {
      this.running = false;
    }
  }
}
