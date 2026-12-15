'use client';

import type { StaffPickup } from '@wasli/shared';
import { useMemo, useState } from 'react';
import { Icon } from '@/components/app/icons';
import { statusLabel } from '@/components/app/labels';
import { Remote } from '@/components/app/loader';
import { useDash } from '@/components/app/locale';
import { SkeletonRegion, TableSkeleton } from '@/components/app/skeleton';
import { DataTable, PageHeader, PersonMark, SearchBar, StatusBadge } from '@/components/app/ui';

const terminal = ['HANDED_OVER', 'CANCELLED', 'REJECTED', 'EXPIRED'] as const;

export default function HistoryPage() {
  const { locale, text } = useDash();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const filters = [
    submitted ? { key: 'q', label: submitted, clear: () => { setQuery(''); setSubmitted(''); } } : null,
    status ? { key: 'status', label: statusLabel(status, locale), clear: () => setStatus('') } : null,
    from ? { key: 'from', label: from, clear: () => setFrom('') } : null,
    to ? { key: 'to', label: to, clear: () => setTo('') } : null,
  ].filter((filter): filter is { key: string; label: string; clear: () => void } => filter !== null);
  return (
    <div className="dk-roster-page">
      <PageHeader title={text.pages['/app/history']} lede={text.historyNote} />
      <section className="dk-roster">
        <div className="dk-roster-bar">
          <SearchBar label={text.search} placeholder={text.search} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
          <div className="dk-roster-filters">
            <select className="dk-roster-select" aria-label={text.status} title={status ? statusLabel(status, locale) : text.allStatuses} value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{text.allStatuses}</option>
              {terminal.map((item) => <option key={item} value={item}>{statusLabel(item, locale)}</option>)}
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
        <Remote<{ requests: StaffPickup[] }>
          path={`/operations/queue${submitted ? `?q=${encodeURIComponent(submitted)}` : ''}`}
          refreshMs={8000}
          skeleton={<SkeletonRegion label={text.loading}><TableSkeleton columns={5} /></SkeletonRegion>}
          render={(data) => <HistoryTable requests={data.requests} status={status} from={from} to={to} />}
        />
      </section>
    </div>
  );
}

function HistoryTable({ requests, status, from, to }: { requests: StaffPickup[]; status: string; from: string; to: string }) {
  const { locale, text } = useDash();
  const rows = useMemo(() => requests.filter((request) => {
    if (!terminal.includes(request.status as (typeof terminal)[number])) return false;
    if (status && request.status !== status) return false;
    const day = request.requestedAt.slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    return true;
  }), [requests, status, from, to]);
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
