import type { CSSProperties, ReactNode } from 'react';

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span className={className ? `dk-skel ${className}` : 'dk-skel'} style={style} />;
}

export function SkeletonRegion({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dk-skel-stack" role="status" aria-busy="true" aria-label={label}>
      {children}
    </div>
  );
}

export function PageHeaderSkeleton() {
  return (
    <header className="dk-page-head" aria-hidden="true">
      <div>
        <Skeleton className="dk-skel-kicker" />
        <Skeleton className="dk-skel-heading" />
        <Skeleton className="dk-skel-lede" />
      </div>
    </header>
  );
}

export function StatsCardSkeleton() {
  return (
    <article className="dk-stat" aria-hidden="true">
      <span className="dk-stat-icon"><Skeleton className="dk-skel-icon" /></span>
      <Skeleton className="dk-skel-line" />
      <Skeleton className="dk-skel-value" />
    </article>
  );
}

export function PickupQueueSkeleton({ variant = 'panel' }: { variant?: 'panel' | 'board' }) {
  if (variant === 'board') {
    return (
      <div className="dk-board" aria-hidden="true">
        {Array.from({ length: 2 }, (_, index) => (
          <article className="dk-skel-request" key={index}>
            <Skeleton className="dk-skel-line" />
            <Skeleton className="dk-skel-line short" />
            <Skeleton className="dk-skel-line" style={{ width: '40%' }} />
          </article>
        ))}
      </div>
    );
  }
  return (
    <section className="dk-panel-card navy dk-queue" aria-hidden="true">
      <header>
        <Skeleton className="dk-skel-line light" />
        <Skeleton className="dk-skel-pill" />
      </header>
      <ul className="dk-queue-list">
        {Array.from({ length: 3 }, (_, index) => (
          <li className="dk-skel-row" key={index}>
            <Skeleton className="dk-skel-line light" />
            <Skeleton className="dk-skel-line light short" />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TimelineSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <section className="dk-panel-card" aria-hidden="true">
      <header>
        <Skeleton className="dk-skel-line" style={{ width: 140 }} />
        <Skeleton className="dk-skel-line" style={{ width: 72 }} />
      </header>
      <ol className="dk-activity">
        {Array.from({ length: rows }, (_, index) => (
          <li key={index}>
            <Skeleton className="dk-skel-line" />
            <Skeleton className="dk-skel-line short" />
            <Skeleton className="dk-skel-line" style={{ width: 120 }} />
          </li>
        ))}
      </ol>
    </section>
  );
}

export function TableSkeleton({ columns = 5, rows = 6 }: { columns?: number; rows?: number }) {
  return (
    <div className="dk-sheet" aria-hidden="true">
      <table className="dk-table">
        <thead>
          <tr>
            {Array.from({ length: columns }, (_, index) => (
              <th key={index}><Skeleton className="dk-skel-line" /></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, row) => (
            <tr key={row}>
              {Array.from({ length: columns }, (_, column) => (
                <td key={column}><Skeleton className="dk-skel-line" style={{ width: column === 0 ? '78%' : '58%' }} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <div className="dk-facts" aria-hidden="true">
      {Array.from({ length: fields }, (_, index) => (
        <div key={index}>
          <Skeleton className="dk-skel-label" />
          <Skeleton className="dk-skel-field" />
        </div>
      ))}
    </div>
  );
}

export function FilterSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="dk-filters" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <Skeleton key={index} className="dk-skel-control" />)}
    </div>
  );
}

export function DirectorySkeleton({ label, columns, filters = 2 }: { label: string; columns: number; filters?: number }) {
  return (
    <SkeletonRegion label={label}>
      <FilterSkeleton count={filters} />
      <TableSkeleton columns={columns} />
    </SkeletonRegion>
  );
}

export function ScheduleSkeleton({ label }: { label: string }) {
  return (
    <SkeletonRegion label={label}>
      <div className="dk-tt" aria-hidden="true">
        <div className="dk-stats dk-tt-stats">
          {Array.from({ length: 4 }, (_, index) => <StatsCardSkeleton key={index} />)}
        </div>
        <div className="dk-tt-bar"><Skeleton className="dk-skel-line" style={{ width: '240px' }} /></div>
        <article className="dk-tt-day is-selected">
          <div className="dk-tt-dayhead"><Skeleton className="dk-skel-line" style={{ width: '180px' }} /></div>
          {Array.from({ length: 3 }, (_, index) => <Skeleton key={index} className="dk-skel-line" style={{ margin: '12px 16px', width: '70%' }} />)}
        </article>
      </div>
    </SkeletonRegion>
  );
}

export function DashboardSkeleton({ label, cards = 6, links = 5 }: { label: string; cards?: number; links?: number }) {
  return (
    <SkeletonRegion label={label}>
      <PageHeaderSkeleton />
      <div className="dk-stats">
        {Array.from({ length: cards }, (_, index) => <StatsCardSkeleton key={index} />)}
      </div>
      <div className="dk-grid">
        <PickupQueueSkeleton />
        <TimelineSkeleton />
      </div>
      <div className="dk-links" aria-hidden="true">
        {Array.from({ length: links }, (_, index) => (
          <article className="dk-skel-link" key={index}>
            <Skeleton className="dk-skel-icon" />
            <Skeleton className="dk-skel-line" />
          </article>
        ))}
      </div>
    </SkeletonRegion>
  );
}
