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

export function StatsCardSkeleton({ kpi = false, lead = false, compact = false }: { kpi?: boolean; lead?: boolean; compact?: boolean }) {
  if (kpi) {
    const className = ['dk-kpi', lead ? 'dk-kpi-lead' : '', compact ? 'dk-kpi-compact' : ''].filter(Boolean).join(' ');
    return (
      <article className={className} aria-hidden="true">
        <span className="dk-kpi-mark" />
        <Skeleton className="dk-skel-line" />
        <span className="dk-kpi-go" />
        <Skeleton className="dk-skel-value" />
        <Skeleton className="dk-skel-line short" />
      </article>
    );
  }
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
    <section className="dk-panel-card dk-queue" aria-hidden="true">
      <header>
        <Skeleton className="dk-skel-line" />
        <Skeleton className="dk-skel-pill" />
      </header>
      <ul className="dk-queue-list">
        {Array.from({ length: 5 }, (_, index) => (
          <li className="dk-skel-row" key={index}>
            <Skeleton className="dk-skel-line" />
            <Skeleton className="dk-skel-line short" />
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
    <div className="dk-sheet dk-skel-sheet" aria-hidden="true">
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
        <div className="dk-kpi-grid">
          {Array.from({ length: 4 }, (_, index) => <StatsCardSkeleton key={index} kpi />)}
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

export function DashboardSkeleton({ label, admin = true, links = 6 }: { label: string; admin?: boolean; links?: number }) {
  const primary = admin ? 4 : 1;
  return (
    <SkeletonRegion label={label}>
      <header className="dk-welcome" aria-hidden="true">
        <div className="dk-welcome-copy">
          <Skeleton className="dk-skel-heading" />
          <Skeleton className="dk-skel-lede" />
        </div>
        <Skeleton className="dk-skel-live" />
      </header>
      <div className="dk-kpi-row">
        {Array.from({ length: primary }, (_, index) => <StatsCardSkeleton key={index} kpi />)}
      </div>
      <div className="dk-stage">
        <PickupQueueSkeleton />
        <div className="dk-aside">
          <TimelineSkeleton />
          <div className="dk-aside-metrics">
            <article className="dk-status-card is-preparing" aria-hidden="true"><Skeleton className="dk-skel-value" /></article>
            <article className="dk-status-card is-ready" aria-hidden="true"><Skeleton className="dk-skel-value" /></article>
          </div>
        </div>
      </div>
      <nav className="dk-jump" aria-hidden="true">
        <div className="dk-jump-list">
          {Array.from({ length: links }, (_, index) => (
            <article className="dk-skel-link" key={index}>
              <Skeleton className="dk-skel-icon" />
              <Skeleton className="dk-skel-line" />
            </article>
          ))}
        </div>
      </nav>
    </SkeletonRegion>
  );
}
