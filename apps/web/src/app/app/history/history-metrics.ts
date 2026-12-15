import { addDays, localISODate, mondayOf } from '../../../components/app/schedule-board';

export const historyStatuses = ['HANDED_OVER', 'CANCELLED', 'REJECTED', 'EXPIRED'] as const;
export type HistoryStatus = (typeof historyStatuses)[number];

export function historyDay(requestedAt: string): string {
  return requestedAt.slice(0, 10);
}

/** Same selection as the history table: terminal requests, then status and date filters. */
export function historySelection<T extends { status: string; requestedAt: string }>(
  requests: readonly T[],
  filter: { status: string; from: string; to: string },
): T[] {
  return requests.filter((request) => {
    if (!historyStatuses.includes(request.status as HistoryStatus)) return false;
    if (filter.status && request.status !== filter.status) return false;
    const day = historyDay(request.requestedAt);
    if (filter.from && day < filter.from) return false;
    if (filter.to && day > filter.to) return false;
    return true;
  });
}

export function historyMetrics(
  rows: readonly { status: string; requestedAt: string }[],
  today = localISODate(new Date()),
): { total: number; today: number; week: number; byStatus: Record<HistoryStatus, number> } {
  const start = mondayOf(today);
  const end = addDays(start, 6);
  const byStatus: Record<HistoryStatus, number> = { HANDED_OVER: 0, CANCELLED: 0, REJECTED: 0, EXPIRED: 0 };
  let todayCount = 0;
  let weekCount = 0;
  for (const row of rows) {
    const day = historyDay(row.requestedAt);
    if (day === today) todayCount += 1;
    if (day >= start && day <= end) weekCount += 1;
    if (historyStatuses.includes(row.status as HistoryStatus)) byStatus[row.status as HistoryStatus] += 1;
  }
  return { total: rows.length, today: todayCount, week: weekCount, byStatus };
}
