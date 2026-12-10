'use client';

import { ACTIVE_PICKUP_STATUSES, type StaffPickup } from '@wasli/shared';
import { useRef, useState } from 'react';
import { staffFeedback } from '@/components/app/feedback';
import { issueText, pinIssue, reasonIssue } from '@/components/app/form-rules';
import { statusLabel } from '@/components/app/labels';
import { Remote } from '@/components/app/loader';
import { FilterSkeleton, PickupQueueSkeleton, SkeletonRegion } from '@/components/app/skeleton';
import { useDash } from '@/components/app/locale';
import { useRecords } from '@/components/app/records';
import { useToast } from '@/components/app/toast';
import { EmptyState, FilterBar, PageHeader, SearchBar, StatusBadge } from '@/components/app/ui';
import { readSession, staffPost } from '@/lib/api';

export default function PickupsPage() {
  const { locale, text } = useDash();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [className, setClassName] = useState('');
  const [status, setStatus] = useState('');
  const classes = useRecords<{ items: { id: string; name: string }[] }>('/operations/classes');
  return (
    <>
      <PageHeader title={text.pages['/app/pickups']} lede={text.pickupsLede} />
      <Remote<{ requests: StaffPickup[] }>
        path={`/operations/queue${submitted ? `?q=${encodeURIComponent(submitted)}` : ''}`}
        refreshMs={8000}
        skeleton={(
          <SkeletonRegion label={text.loading}>
            <FilterSkeleton count={3} />
            <PickupQueueSkeleton variant="board" />
          </SkeletonRegion>
        )}
        render={(data, reload) => {
          const active = data.requests.filter((request) => (ACTIVE_PICKUP_STATUSES as readonly string[]).includes(request.status));
          const classNames = [...new Set([...(classes.data?.items.map((course) => course.name) ?? []), ...active.map((request) => request.className).filter((name): name is string => Boolean(name))])].sort((left, right) => left.localeCompare(right, locale));
          const visible = active.filter((request) => (className ? request.className === className : true) && (status ? request.status === status : true));
          return (
            <>
              <FilterBar>
                <SearchBar label={text.search} placeholder={text.search} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
                <select aria-label={text.className} value={className} onChange={(event) => setClassName(event.target.value)}>
                  <option value="">{text.allClasses}</option>
                  {classNames.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
                <select aria-label={text.status} value={status} onChange={(event) => setStatus(event.target.value)}>
                  <option value="">{text.allActive}</option>
                  {ACTIVE_PICKUP_STATUSES.map((value) => <option key={value} value={value}>{statusLabel(value, locale)}</option>)}
                </select>
              </FilterBar>
              <Queue requests={visible} reload={reload} />
            </>
          );
        }}
      />
    </>
  );
}

function Queue({ requests, reload }: { requests: StaffPickup[]; reload: () => void }) {
  const { text } = useDash();
  if (requests.length === 0) {
    return (
      <div className="dk-empty-panel">
        <EmptyState icon="pickups">{text.noPickups}</EmptyState>
      </div>
    );
  }
  return (
    <div className="dk-board">
      {requests.map((request) => <RequestCard key={request.id} request={request} reload={reload} />)}
    </div>
  );
}

function RequestCard({ request, reload }: { request: StaffPickup; reload: () => void }) {
  const { locale, text } = useDash();
  const roles = readSession()?.user.roles ?? [];
  const canPrepare = roles.includes('TEACHER') || roles.includes('CENTER_ADMIN');
  const canVerify = canPrepare || roles.includes('RECEPTION');
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [pin, setPin] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [pinError, setPinError] = useState<string | undefined>();
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const when = (value: string | null) => (value ? new Date(value).toLocaleTimeString(locale === 'ar' ? 'ar-MA' : 'fr-MA', { hour: '2-digit', minute: '2-digit' }) : text.unavailable);

  async function act(path: string, success: string, body?: unknown): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    try {
      await staffPost(path, body);
      toast.success(success);
      reload();
      return true;
    } catch (error) {
      const message = staffFeedback(error, text);
      toast.error(text.toastFailed, message === text.toastFailed ? undefined : message);
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <article className="dk-panel-card dk-request">
      <div className="dk-request-head">
        <h2>{request.studentName}</h2>
        <StatusBadge status={request.status} label={statusLabel(request.status, locale)} />
      </div>
      <dl className="dk-meta">
        <div><dt>{text.className}</dt><dd>{request.className ?? text.unavailable}</dd></div>
        <div><dt>{text.parent}</dt><dd>{request.parentName || text.unavailable}</dd></div>
        <div><dt>{text.arrival}</dt><dd dir="ltr">{when(request.requestedAt)}</dd></div>
        <div><dt>{text.finish}</dt><dd dir="ltr">{when(request.scheduledEndAt)}</dd></div>
      </dl>
      {request.delayReason ? <p className="dk-muted">{request.delayReason}</p> : null}
      <div className="dk-actions">
        {canPrepare && request.status === 'NOTIFIED' ? <button className="dk-btn" type="button" disabled={pending} aria-busy={pending} onClick={() => void act(`/pickup-requests/${request.id}/prepare`, text.pickupUpdated)}>{pending ? text.loading : text.prepare}</button> : null}
        {canPrepare && (request.status === 'NOTIFIED' || request.status === 'PREPARING') ? (
          <>
            <input className="dk-field" aria-label={text.delayPlaceholder} aria-invalid={reasonError ? true : undefined} value={reason} placeholder={text.delayPlaceholder} onChange={(event) => { const value = event.target.value; setReason(value); setReasonError((current) => current ? issueText(reasonIssue(value), text) : undefined); }} onBlur={(event) => setReasonError(issueText(reasonIssue(event.target.value), text))} />
            {reasonError ? <span className="dk-field-error" role="alert">{reasonError}</span> : null}
            <button className="dk-btn soft" type="button" disabled={pending} aria-busy={pending} onClick={() => {
              const issue = reasonIssue(reason);
              setReasonError(issueText(issue, text));
              if (!issue) void act(`/pickup-requests/${request.id}/delay`, text.pickupDelayed, { reason: reason.trim() }).then((ok) => { if (ok) setReason(''); });
            }}>{pending ? text.loading : text.delay}</button>
          </>
        ) : null}
        {canPrepare && request.status === 'PREPARING' ? <button className="dk-btn" type="button" disabled={pending} aria-busy={pending} onClick={() => void act(`/pickup-requests/${request.id}/ready`, text.pickupUpdated)}>{pending ? text.loading : text.markReady}</button> : null}
        {canVerify && request.status === 'READY' ? (
          <>
            <input className="dk-field" aria-label={text.pinPlaceholder} aria-invalid={pinError ? true : undefined} value={pin} inputMode="numeric" dir="ltr" placeholder={text.pinPlaceholder} onChange={(event) => { const value = event.target.value; setPin(value); setPinError((current) => current ? issueText(pinIssue(value), text) : undefined); }} onBlur={(event) => setPinError(issueText(pinIssue(event.target.value), text))} />
            {pinError ? <span className="dk-field-error" role="alert">{pinError}</span> : null}
            <button className="dk-btn" type="button" disabled={pending} aria-busy={pending} onClick={() => {
              const issue = pinIssue(pin);
              setPinError(issueText(issue, text));
              if (!issue) void act(`/pickup-requests/${request.id}/verify-handover`, text.pickupUpdated, { pin: pin.trim() }).then((ok) => { if (ok) setPin(''); });
            }}>{pending ? text.loading : text.verify}</button>
          </>
        ) : null}
      </div>
    </article>
  );
}
