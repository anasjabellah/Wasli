import { DeliveryRejected, messageExposesPin, type PushMessage, type PushTransport } from './outbox-delivery.js';

export class MockPushTransport implements PushTransport {
  readonly delivered: string[] = [];

  async send(message: PushMessage): Promise<void> {
    if (messageExposesPin(message)) throw new DeliveryRejected(true);
    if (this.delivered.includes(message.notificationId)) return;
    this.delivered.push(message.notificationId);
  }
}

export class WebhookPushTransport implements PushTransport {
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = 10_000,
  ) {}

  async send(message: PushMessage): Promise<void> {
    if (messageExposesPin(message)) throw new DeliveryRejected(true);
    let response: Response;
    try {
      response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'idempotency-key': message.notificationId,
          authorization: `Bearer ${this.token}`,
        },
        body: JSON.stringify({
          notificationId: message.notificationId,
          userId: message.userId,
          title: message.title,
          body: message.body,
        }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new DeliveryRejected(false);
    }
    if (response.ok) return;
    const permanent = response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429;
    throw new DeliveryRejected(permanent);
  }
}
