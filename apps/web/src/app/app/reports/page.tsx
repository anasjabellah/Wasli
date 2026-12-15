'use client';

import type { IconName } from '@/components/app/icons';
import { statusLabel } from '@/components/app/labels';
import { Remote } from '@/components/app/loader';
import { useDash } from '@/components/app/locale';
import { PageHeaderSkeleton, SkeletonRegion, StatsCardSkeleton } from '@/components/app/skeleton';
import { EmptyState, PageHeader, StatCard, type StatTone } from '@/components/app/ui';

function reportTone(status: string): StatTone {
  if (['READY', 'HANDED_OVER', 'COMPLETED', 'ACTIVE'].includes(status)) return 'positive';
  if (['PREPARING', 'NOTIFIED', 'IN_PROGRESS'].includes(status)) return 'info';
  if (['PENDING', 'PENDING_APPROVAL', 'SCHEDULED', 'INVITED', 'DELAYED'].includes(status)) return 'warning';
  if (['CANCELLED', 'REJECTED', 'EXPIRED', 'SUSPENDED'].includes(status)) return 'danger';
  return 'default';
}

function reportIcon(status: string): IconName {
  if (status === 'READY' || status === 'HANDED_OVER' || status === 'COMPLETED') return 'check';
  if (status === 'PREPARING' || status === 'SCHEDULED' || status === 'DELAYED') return 'clock';
  if (status === 'CANCELLED' || status === 'REJECTED' || status === 'EXPIRED' || status === 'SUSPENDED') return 'alert';
  return 'pickups';
}

export default function ReportsPage() {
  const { locale, text } = useDash();
  return (
    <Remote<{ counts: Record<string, number> }>
      path="/operations/overview"
      refreshMs={8000}
      skeleton={(
        <SkeletonRegion label={text.loading}>
          <PageHeaderSkeleton />
          <div className="dk-kpi-grid">
            {Array.from({ length: 4 }, (_, index) => <StatsCardSkeleton key={index} kpi />)}
          </div>
        </SkeletonRegion>
      )}
      render={(data) => {
        const entries = Object.entries(data.counts);
        const empty = entries.every(([, count]) => count === 0);
        return (
          <>
            <PageHeader title={text.pages['/app/reports']} lede={text.reportsNote} />
            {empty ? <EmptyState>{text.noReports}</EmptyState> : (
              <div className="dk-kpi-grid">
                {entries.map(([status, count]) => (
                  <StatCard key={status} icon={reportIcon(status)} tone={reportTone(status)} label={statusLabel(status, locale)} value={count} />
                ))}
              </div>
            )}
          </>
        );
      }}
    />
  );
}
