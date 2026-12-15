'use client';

import type { StaffPickup } from '@wasli/shared';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/app/icons';
import { statusLabel } from '@/components/app/labels';
import { Remote } from '@/components/app/loader';
import { useDash } from '@/components/app/locale';
import { SkeletonRegion, StatsCardSkeleton, TableSkeleton } from '@/components/app/skeleton';
import { DataTable, PageHeader, PersonMark, SearchBar, StatCard, StatusBadge, type StatTone } from '@/components/app/ui';
import { historyMetrics, historySelection, historyStatuses, type HistoryStatus } from './history-metrics';

const historyTone: Record<HistoryStatus, StatTone> = {
  HANDED_OVER: 'positive',
  CANCELLED: 'danger',
  REJECTED: 'danger',
  EXPIRED: 'danger',
};

export default function HistoryPage() {
  const { locale, text } = useDash();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [kpiHost, setKpiHost] = useState<HTMLDivElement | null>(null);
  const [tableHost, setTableHost] = useState<HTMLDivElement | null>(null);
  const filters = [
    submitted ? { key: 'q', label: submitted, clear: () => { setQuery(''); setSubmitted(''); } } : null,
    status ? { key: 'status', label: statusLabel(status, locale), clear: () => setStatus('') } : null,
    from ? { key: 'from', label: from, clear: () => setFrom('') } : null,
    to ? { key: 'to', label: to, clear: () => setTo('') } : null,
  ].filter((filter): filter is { key: string; label: string; clear: () => void } => filter !== null);
  const toolbar = (
    <>
      <div className="dk-roster-bar">
        <SearchBar label={text.search} placeholder={text.search} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
        <div className="dk-roster-filters">
          <select className="dk-roster-select" aria-label={text.status} title={status ? statusLabel(status, locale) : text.allStatuses} value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">{text.allStatuses}</option>
            {historyStatuses.map((item) => <option key={item} value={item}>{statusLabel(item, locale)}</option>)}
          </select>
          <label className="dk-roster-field dk-roster-date">
            <span>{text.from}</span>
            <input type="date" aria-label={text.from} dir="ltr" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="dk-roster-field dk-roster-date">
            <span>{text.to}</span>
            <input type="date" aria-label={text.to} dir="ltr" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
        </div>
      </div>
      {filters.length > 0 ? (
        <div className="dk-roster-chips">
          {filters.map((filter) => (
            <button key={filter.key} className="dk-filter-chip" type="button" onClick={filter.clear} aria-label={text.removeFilter.replaceAll('{label}', filter.label)}>
              <span>{filter.label}</span>
              <Icon name="close" size={14} />
            </button>
          ))}
          <button className="dk-filter-clear" type="button" onClick={() => { setQuery(''); setSubmitted(''); setStatus(''); setFrom(''); setTo(''); }}>{text.clearFilters}</button>
        </div>
      ) : null}
    </>
  );
  const metricsView = (rows: StaffPickup[]) => {
    const metrics = historyMetrics(rows);
    return (
      <div className="dk-kpi-grid" aria-label={text.pages['/app/history']}>
        <StatCard icon="pickups" tone="default" label={text.historyTotal} value={metrics.total} hint={text.historyTotalHint} />
        <StatCard icon="calendar" tone="info" label={text.historyToday} value={metrics.today} hint={text.historyTodayHint} />
        <StatCard icon="clock" tone="secondary" label={text.historyWeek} value={metrics.week} hint={text.historyWeekHint} />
        {historyStatuses.map((item) => (
          <StatCard key={item} icon={item === 'HANDED_OVER' ? 'check' : 'alert'} tone={historyTone[item]} label={statusLabel(item, locale)} value={metrics.byStatus[item]} hint={text.historyStatusHint} />
        ))}
      </div>
    );
  };
  return (
    <div className="dk-roster-page">
      <PageHeader title={text.pages['/app/history']} lede={text.historyNote} />
      <div ref={setKpiHost} />
      {kpiHost && tableHost ? (
        <Remote<{ requests: StaffPickup[] }>
          path={`/operations/queue${submitted ? `?q=${encodeURIComponent(submitted)}` : ''}`}
          refreshMs={8000}
          skeleton={(
            <SkeletonRegion label={text.loading}>
              {createPortal(
                <div className="dk-kpi-grid">{Array.from({ length: 7 }, (_, index) => <StatsCardSkeleton key={index} kpi />)}</div>,
                kpiHost,
              )}
              {createPortal(<TableSkeleton columns={5} />, tableHost)}
            </SkeletonRegion>
          )}
          render={(data) => {
            const rows = historySelection(data.requests, { status, from, to });
            return (
              <>
                {createPortal(metricsView(rows), kpiHost)}
                {createPortal(<HistoryTable rows={rows} />, tableHost)}
              </>
            );
          }}
        />
      ) : null}
      <section className="dk-roster">
        {toolbar}
        <div ref={setTableHost} />
      </section>
    </div>
  );
}

function HistoryTable({ rows }: { rows: StaffPickup[] }) {
  const { locale, text } = useDash();
  return (
    <DataTable
      columns={[text.student, text.className, text.parent, text.status, text.time]}
      empty={text.noHistory}
      rows={rows.map((request) => ({
        id: request.id,
        cells: [
          <PersonMark key={`${request.id}-student`} name={request.studentName} seed={request.id} />,
          request.className ?? text.unavailable,
          request.parentName,
          <StatusBadge key={`${request.id}-status`} status={request.status} label={statusLabel(request.status, locale)} />,
          new Date(request.requestedAt).toLocaleString(locale === 'ar' ? 'ar-MA' : 'fr-MA'),
        ],
      }))}
    />
  );
}
