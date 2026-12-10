import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addCalendarDays, calendarDate, dateOnly, zonedDateTime, zonedParts, type ZonedParts } from './session-clock.js';

const HORIZON_DAYS = 14;
type Tx = Prisma.TransactionClient;

@Injectable()
export class SessionLifecycleService {
  constructor(private readonly prisma: PrismaService) {}

  async ensure(centerId: string, userId?: string): Promise<void> {
    await this.prisma.withTenant(centerId, (tx) => this.apply(tx, centerId), userId);
  }

  async apply(tx: Tx, centerId: string, now = new Date()): Promise<void> {
    const center = await tx.center.findUnique({ where: { id: centerId }, select: { timezone: true } });
    const timeZone = center?.timezone || 'Africa/Casablanca';
    await this.closeElapsed(tx, now);
    const today = zonedParts(now, timeZone);
    const schedules = await tx.classSchedule.findMany({
      where: { deletedAt: null, class: { deletedAt: null } },
      include: { class: { select: { id: true, status: true } } },
    });
    for (const schedule of schedules) {
      if (schedule.class.status !== 'ACTIVE') {
        await this.cancelUpcoming(tx, schedule.id, now);
        continue;
      }
      const kept = new Set<string>();
      for (let offset = 0; offset < HORIZON_DAYS; offset += 1) {
        const day = addCalendarDays(today, offset);
        const stamp = calendarDate(day);
        if (!this.covers(schedule, stamp, day, timeZone)) continue;
        kept.add(stamp);
        await this.upsert(tx, {
          centerId,
          classId: schedule.classId,
          scheduleId: schedule.id,
          sessionDate: dateOnly(stamp),
          startsAt: zonedDateTime(day.year, day.month, day.day, ...this.clock(schedule.startTime), timeZone),
          scheduledEndAt: zonedDateTime(day.year, day.month, day.day, ...this.clock(schedule.endTime), timeZone),
          now,
        });
      }
      await this.cancelUnmatched(tx, schedule.id, kept, now);
    }
  }

  async cancelUpcoming(tx: Tx, scheduleId: string, now = new Date()): Promise<number> {
    const result = await tx.classSession.updateMany({
      where: { scheduleId, deletedAt: null, status: 'SCHEDULED', startsAt: { gt: now } },
      data: { status: 'CANCELLED' },
    });
    return result.count;
  }

  private async closeElapsed(tx: Tx, now: Date): Promise<void> {
    await tx.classSession.updateMany({
      where: {
        deletedAt: null,
        status: { in: ['SCHEDULED', 'IN_PROGRESS', 'DELAYED'] },
        scheduledEndAt: { lte: now },
      },
      data: { status: 'COMPLETED', actualEndAt: now },
    });
    await tx.classSession.updateMany({
      where: { deletedAt: null, status: 'SCHEDULED', startsAt: { lte: now }, scheduledEndAt: { gt: now } },
      data: { status: 'IN_PROGRESS' },
    });
  }

  private covers(
    schedule: { weekday: string; effectiveFrom: Date; effectiveUntil: Date | null },
    stamp: string,
    day: Pick<ZonedParts, 'year' | 'month' | 'day'>,
    timeZone: string,
  ): boolean {
    const weekday = zonedParts(zonedDateTime(day.year, day.month, day.day, 12, 0, timeZone), timeZone).weekday;
    if (weekday !== schedule.weekday) return false;
    const from = schedule.effectiveFrom.toISOString().slice(0, 10);
    const until = schedule.effectiveUntil ? schedule.effectiveUntil.toISOString().slice(0, 10) : null;
    return stamp >= from && (until === null || stamp <= until);
  }

  private async upsert(
    tx: Tx,
    input: {
      centerId: string;
      classId: string;
      scheduleId: string;
      sessionDate: Date;
      startsAt: Date;
      scheduledEndAt: Date;
      now: Date;
    },
  ): Promise<void> {
    const existing = await tx.classSession.findFirst({
      where: { scheduleId: input.scheduleId, sessionDate: input.sessionDate, deletedAt: null },
    });
    if (existing?.status === 'CANCELLED') return;
    if (existing && (existing.startsAt <= input.now || existing.status !== 'SCHEDULED')) return;
    if (existing) {
      await tx.classSession.update({
        where: { id: existing.id },
        data: { startsAt: input.startsAt, scheduledEndAt: input.scheduledEndAt, classId: input.classId },
      });
      return;
    }
    const status = input.scheduledEndAt <= input.now ? 'COMPLETED' : input.startsAt <= input.now ? 'IN_PROGRESS' : 'SCHEDULED';
    await tx.$executeRaw`
      INSERT INTO class_sessions (
        id, center_id, class_id, schedule_id, session_date, starts_at, scheduled_end_at, status, created_at, updated_at
      ) VALUES (
        ${randomUUID()}::uuid,
        ${input.centerId}::uuid,
        ${input.classId}::uuid,
        ${input.scheduleId}::uuid,
        ${input.sessionDate}::date,
        ${input.startsAt},
        ${input.scheduledEndAt},
        ${status}::"SessionStatus",
        NOW(),
        NOW()
      )
      ON CONFLICT (schedule_id, session_date) DO NOTHING
    `;
  }

  private async cancelUnmatched(tx: Tx, scheduleId: string, kept: Set<string>, now: Date): Promise<void> {
    const upcoming = await tx.classSession.findMany({
      where: { scheduleId, deletedAt: null, status: 'SCHEDULED', startsAt: { gt: now } },
      select: { id: true, sessionDate: true },
    });
    const stale = upcoming.filter((session) => !session.sessionDate || !kept.has(session.sessionDate.toISOString().slice(0, 10)));
    if (stale.length === 0) return;
    await tx.classSession.updateMany({
      where: { id: { in: stale.map((session) => session.id) } },
      data: { status: 'CANCELLED' },
    });
  }

  private clock(value: string): [number, number] {
    const [hour, minute] = value.split(':').map((part) => Number(part));
    return [hour ?? 0, minute ?? 0];
  }
}
