'use client';

import { statusLabel } from '@/components/app/labels';
import { Remote } from '@/components/app/loader';
import { useDash } from '@/components/app/locale';
import { PageHeaderSkeleton, Skeleton, SkeletonRegion } from '@/components/app/skeleton';
import { EmptyState, PageHeader, StatusBadge } from '@/components/app/ui';

export default function ReportsPage() {
  const { locale, text } = useDash();
  return (
    <Remote<{ counts: Record<string, number> }>
      path="/operations/overview"
      refreshMs={8000}
      skeleton={(
        <SkeletonRegion label={text.loading}>
          <PageHeaderSkeleton />
          <div className="dk-card dk-bars" aria-hidden="true">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index}>
                <Skeleton className="dk-skel-line" />
                <Skeleton className="dk-skel-line" style={{ height: 8, width: '100%', borderRadius: 99 }} />
              </div>
            ))}
          </div>
        </SkeletonRegion>
      )}
      render={(data) => {
        const entries = Object.entries(data.counts);
        const max = Math.max(1, ...entries.map(([, count]) => count));
        const empty = entries.every(([, count]) => count === 0);
        return (
          <>
            <PageHeader title={text.pages['/app/reports']} lede={text.reportsNote} />
            {empty ? <EmptyState>{text.noReports}</EmptyState> : (
              <div className="dk-card dk-bars">
                {entries.map(([status, count]) => (
                  <div key={status}>
                    <span><StatusBadge status={status} label={statusLabel(status, locale)} /> · {count}</span>
                    <div className="dk-meter"><span style={{ width: `${(count / max) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </>
        );
      }}
    />
  );
}
