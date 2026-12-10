import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { backoff, type DueOutbox, type OutboxStore } from './outbox-delivery.js';

type OutboxTx = Prisma.TransactionClient;

export function pendingClaimWhere(id: string, attemptCount: number): {
  id: string;
  status: 'PENDING';
  attemptCount: number;
} {
  return { id, status: 'PENDING', attemptCount };
}

export function createOutboxStore(prisma: PrismaService): OutboxStore {
  return {
    async due(now, limit) {
      return prisma.withPlatformAccess(async (tx) => {
        const rows = await tx.notificationOutbox.findMany({
          where: { status: 'PENDING', nextAttemptAt: { lte: now } },
          orderBy: { nextAttemptAt: 'asc' },
          take: limit,
          include: { notification: { select: { title: true, body: true, userId: true } } },
        });
        return rows.map((row): DueOutbox => ({
          id: row.id,
          notificationId: row.notificationId,
          attemptCount: row.attemptCount,
          nextAttemptAt: row.nextAttemptAt,
          status: row.status,
          title: row.notification.title,
          body: row.notification.body,
          userId: row.notification.userId,
        }));
      });
    },
    async claim(id, attemptCount, now) {
      return prisma.withPlatformAccess(async (tx) => {
        const claimed = await tx.notificationOutbox.updateMany({
          where: pendingClaimWhere(id, attemptCount),
          data: { attemptCount: { increment: 1 }, nextAttemptAt: backoff(attemptCount + 1, now) },
        });
        return claimed.count === 1;
      });
    },
    async markSent(id) {
      await prisma.withPlatformAccess(async (tx) => {
        await finish(tx, id, 'SENT', null);
      });
    },
    async markRetry(id, _attemptCount, nextAttemptAt, lastError, status) {
      await prisma.withPlatformAccess(async (tx) => {
        await tx.notificationOutbox.update({
          where: { id },
          data: { nextAttemptAt, lastError, status },
        });
        if (status === 'FAILED') await finish(tx, id, 'FAILED', lastError);
      });
    },
  };
}

async function finish(tx: OutboxTx, id: string, status: 'SENT' | 'FAILED', lastError: string | null): Promise<void> {
  const row = await tx.notificationOutbox.update({
    where: { id },
    data: { status, lastError },
  });
  await tx.notification.update({
    where: { id: row.notificationId },
    data: { status },
  });
}
