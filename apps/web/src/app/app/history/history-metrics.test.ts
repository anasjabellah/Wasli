import { describe, expect, it } from 'vitest';
import { historyMetrics, historySelection } from './history-metrics';

const requests = [
  { id: 'active', status: 'READY', requestedAt: '2026-12-15T09:00:00.000Z' },
  { id: 'today', status: 'HANDED_OVER', requestedAt: '2026-12-15T18:00:00.000Z' },
  { id: 'monday', status: 'EXPIRED', requestedAt: '2026-12-14T08:00:00.000Z' },
  { id: 'older', status: 'CANCELLED', requestedAt: '2026-12-01T08:00:00.000Z' },
  { id: 'rejected', status: 'REJECTED', requestedAt: '2026-12-10T08:00:00.000Z' },
];

describe('history metrics', () => {
  it('keeps only terminal requests inside the date and status filters', () => {
    expect(historySelection(requests, { status: '', from: '2026-12-10', to: '2026-12-15' }).map((row) => row.id)).toEqual(['today', 'monday', 'rejected']);
    expect(historySelection(requests, { status: 'EXPIRED', from: '', to: '' }).map((row) => row.id)).toEqual(['monday']);
  });

  it('counts the selection, the local day, the Monday-Sunday week, and each terminal status', () => {
    const rows = historySelection(requests, { status: '', from: '', to: '' });
    expect(historyMetrics(rows, '2026-12-15')).toEqual({
      total: 4,
      today: 1,
      week: 2,
      byStatus: { HANDED_OVER: 1, CANCELLED: 1, REJECTED: 1, EXPIRED: 1 },
    });
  });
});
