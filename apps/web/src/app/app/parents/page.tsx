'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { emailIssue, focusInvalid, hasIssues, issueText, nameIssue, paintIssue, personIssues, phoneIssue, selectIssue, type Issue } from '@/components/app/form-rules';
import { Icon } from '@/components/app/icons';
import { recordLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { ParentDirectory } from '@/components/app/parent-directory';
import { parentCensus, parentChildOptions, parentDirectoryRows, parentSearchItems, parentSearchPath, parentSearchWaiting } from '@/components/app/parent-page';
import { parentSaveRequest } from '@/components/app/parent-form';
import { useAdmin, useRecords } from '@/components/app/records';
import { DirectorySkeleton, StatsCardSkeleton } from '@/components/app/skeleton';
import { readableInitials, readableNameInitials } from '@/components/app/person-mark';
import { StudentFilter } from '@/components/app/student-filter';
import { ConfirmationDialog, DetailsDialog, ErrorState, FormDialog, LoadingState, PageHeader, SearchBar, SelectInput, StatCard, StatusBadge, TextInput } from '@/components/app/ui';

type Child = { linkId: string; studentId: string; studentName: string; relationship: string; canRequestPickup: boolean };
type Parent = { id: string; firstName: string; lastName: string; email: string; phone: string | null; status: string; children: Child[] };
type Student = { id: string; firstName: string; lastName: string; classes?: { name: string }[] };

const blank = { firstName: '', lastName: '', email: '', phone: '' };

export default function ParentsPage() {
  const { locale, text } = useDash();
  const admin = useAdmin();
  const [query, setQuery] = useState('');
  const [settled, setSettled] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [studentId, setStudentId] = useState('');
  useEffect(() => {
    const next = new URLSearchParams(window.location.search).get('q')?.trim() ?? '';
    setQuery(next);
    setSettled(next);
  }, []);
  useEffect(() => {
    if (settled === null) return;
    const next = query.trim();
    if (next === settled) return;
    const timer = window.setTimeout(() => setSettled(next), 250);
    return () => window.clearTimeout(timer);
  }, [query, settled]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const [unlink, setUnlink] = useState<{ id: string; parent: string; student: string } | null>(null);
  const [failedLink, setFailedLink] = useState<string | null>(null);
  const removing = useRef(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [link, setLink] = useState({ studentId: '', relationship: 'MOTHER', canRequestPickup: true });
  const [issues, setIssues] = useState<Partial<Record<'firstName' | 'lastName' | 'email' | 'phone', Issue>>>({});
  const [linkIssue, setLinkIssue] = useState<Issue | undefined>();
  const census = useRecords<{ items: Parent[] }>('/directory/parents');
  const search = useRecords<{ items: Parent[] }>(parentSearchPath(settled ?? ''));
  const students = useRecords<{ items: Student[] }>('/directory/students');

  function openParent(parent?: Parent): void {
    setIssues({});
    census.clearError();
    setEditing(parent?.id ?? null);
    setForm(parent ? { firstName: parent.firstName, lastName: parent.lastName, email: parent.email, phone: parent.phone ?? '' } : blank);
    setOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    census.clearError();
    const trimmed = { ...form, firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), phone: form.phone.trim() };
    setForm(trimmed);
    const next = personIssues({ ...trimmed, emailRequired: !editing });
    setIssues(next);
    if (hasIssues(next)) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const request = parentSaveRequest(editing, trimmed);
    const ok = await census.mutate(request.path, request.method, request.body, editing ? text.parentUpdated : text.parentAdded);
    if (ok) {
      setOpen(false);
      search.reload();
    }
  }

  async function saveLink(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    if (!linkFor) return;
    census.clearError();
    const issue = selectIssue(link.studentId);
    setLinkIssue(issue);
    if (issue) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const ok = await census.mutate('/directory/parent-links', 'POST', { parentUserId: linkFor, studentId: link.studentId, relationship: link.relationship, canRequestPickup: link.canRequestPickup }, text.parentLinked);
    if (ok) {
      setLinkFor(null);
      search.reload();
    }
  }

  if (census.error && !census.data) return <ErrorState message={census.error} retry={text.retry} onRetry={census.reload} />;
  if (!census.data || settled === null || admin === null) {
    return (
      <>
        <PageHeader title={text.pages['/app/parents']} lede={text.parentsLede} />
        <div className="dk-kpi-grid">
          {Array.from({ length: 4 }, (_, index) => <StatsCardSkeleton key={index} kpi />)}
        </div>
        <DirectorySkeleton label={text.loading} columns={6} filters={3} />
      </>
    );
  }
  if (!admin) return <ErrorState message={text.actionFailed} retry={text.retry} onRetry={() => undefined} />;

  const population = census.data.items;
  const stats = parentCensus(population);
  const liveQuery = query.trim();
  const searched = parentSearchItems(search.data?.items, search.loadedPath, liveQuery, settled);
  const rows = parentDirectoryRows(population, searched, liveQuery, status, studentId);
  const searchWaiting = parentSearchWaiting(liveQuery, settled, search.loadedPath, Boolean(search.error), search.loading);
  const searchFailed = Boolean(search.error) && liveQuery.length > 0 && liveQuery === settled;
  const childOptions = parentChildOptions(students.data?.items ?? [], population, locale);
  const selectedChild = childOptions.find((child) => child.id === studentId)?.name;
  const filtering = Boolean(liveQuery || status || studentId);
  const focus = rows.find((parent) => parent.id === focusId) ?? population.find((parent) => parent.id === focusId) ?? null;
  const linkParent = population.find((parent) => parent.id === linkFor) ?? rows.find((parent) => parent.id === linkFor) ?? null;
  async function removeLink(id: string): Promise<void> {
    if (removing.current || census.pending) return;
    removing.current = true;
    const ok = await census.mutate(`/directory/parent-links/${id}`, 'DELETE', undefined, text.parentUnlinked);
    removing.current = false;
    if (ok) {
      setFailedLink(null);
      setUnlink(null);
      search.reload();
      return;
    }
    setFailedLink(id);
    setUnlink(null);
  }

  const filters = [
    liveQuery ? { key: 'q', label: liveQuery, clear: () => { setQuery(''); setSettled(''); } } : null,
    status ? { key: 'status', label: recordLabel(status, locale), clear: () => setStatus('') } : null,
    studentId ? { key: 'child', label: selectedChild ?? text.student, clear: () => setStudentId('') } : null,
  ].filter((filter): filter is { key: string; label: string; clear: () => void } => filter !== null);

  return (
    <div className="dk-roster-page dk-parents-page">
      <PageHeader title={text.pages['/app/parents']} lede={text.parentsLede}>
        <button className="dk-btn" type="button" onClick={() => openParent()}>{text.newParent}</button>
      </PageHeader>
      <section className="dk-kpi-grid" aria-label={text.pages['/app/parents']}>
        <StatCard icon="parents" tone="default" label={text.pages['/app/parents']} value={stats.total} hint={text.parentTotalHint} />
        <StatCard icon="check" tone="positive" label={text.statActive} value={stats.active} hint={text.parentActiveHint} />
        <StatCard icon="alert" tone="warning" label={text.parentWithoutStudent} value={stats.unlinked} hint={text.parentWithoutStudentHint} />
        <StatCard icon="parents" tone="secondary" label={text.links} value={stats.links} hint={text.kpiLinksHint} />
      </section>
      <section className="dk-roster">
        <div className="dk-roster-bar">
          <SearchBar label={text.searchParents} placeholder={text.searchParents} value={query} onChange={setQuery} onSubmit={() => setSettled(query.trim())} />
          <div className="dk-roster-filters dk-roster-filters-2">
            <select className="dk-roster-select" aria-label={text.status} title={status ? recordLabel(status, locale) : text.allStatuses} value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{text.allStatuses}</option>
              <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
              <option value="INVITED">{recordLabel('INVITED', locale)}</option>
              <option value="INACTIVE">{recordLabel('INACTIVE', locale)}</option>
            </select>
            <StudentFilter
              label={text.children}
              allLabel={text.allChildren}
              emptyLabel={text.noStudentMatch}
              value={studentId}
              options={childOptions}
              onChange={setStudentId}
            />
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
            <button className="dk-filter-clear" type="button" onClick={() => { setQuery(''); setSettled(''); setStatus(''); setStudentId(''); }}>{text.clearFilters}</button>
          </div>
        ) : null}
        {searchFailed && rows.length > 0 ? (
          <div className="dk-search-alert" role="alert">
            <p>{search.error}</p>
            <button className="dk-btn ghost" type="button" onClick={() => search.reload()}>{text.retry}</button>
          </div>
        ) : null}
        {searchFailed && rows.length === 0 ? (
          <ErrorState message={search.error ?? text.actionFailed} retry={text.retry} onRetry={() => search.reload()} />
        ) : searchWaiting && rows.length === 0 ? (
          <div aria-busy="true">
            <LoadingState>{text.loading}</LoadingState>
          </div>
        ) : (
        <ParentDirectory
          parents={rows}
          queryKey={[liveQuery, status, studentId].join('\n')}
          empty={filtering ? text.noParentMatch : text.noParents}
          busy={searchWaiting}
          locale={locale}
          text={text}
          onOpen={(id) => {
            setFailedLink(null);
            census.clearError();
            setFocusId(id);
          }}
          onEdit={(id) => {
            const parent = rows.find((item) => item.id === id) ?? population.find((item) => item.id === id);
            if (parent) openParent(parent);
          }}
          onLink={(id) => {
            setLinkIssue(undefined);
            census.clearError();
            setLink({ studentId: '', relationship: 'MOTHER', canRequestPickup: true });
            setLinkFor(id);
          }}
        />
        )}
      </section>
      <DetailsDialog
        open={focus !== null}
        wide={false}
        panelClass="dk-parent-detail"
        title={focus ? <bdi dir="auto">{`${focus.firstName} ${focus.lastName}`}</bdi> : text.details}
        mark={focus ? readableInitials(focus.firstName, focus.lastName) || undefined : undefined}
        meta={focus ? <StatusBadge status={focus.status} label={recordLabel(focus.status, locale)} /> : undefined}
        footer={<button className="dk-btn ghost" type="button" onClick={() => setFocusId(null)}>{text.closeDialog}</button>}
        onClose={() => setFocusId(null)}
      >
        {focus ? (
          <ParentDetails
            parent={focus}
            locale={locale}
            pending={census.pending}
            failedLink={failedLink}
            error={census.formError}
            onRetry={(child) => { void removeLink(child.linkId); }}
            onUnlink={(child) => {
              setFailedLink(null);
              census.clearError();
              setUnlink({ id: child.linkId, parent: `${focus.firstName} ${focus.lastName}`, student: child.studentName });
            }}
          />
        ) : null}
      </DetailsDialog>
      <FormDialog open={open} title={editing ? text.edit : text.newParent} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <TextInput label={text.firstName} required value={form.firstName} error={issueText(issues.firstName, text)} onChange={(firstName) => { setForm((current) => ({ ...current, firstName })); setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), false)); }} onBlur={(firstName) => setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), true))} />
          <TextInput label={text.lastName} required value={form.lastName} error={issueText(issues.lastName, text)} onChange={(lastName) => { setForm((current) => ({ ...current, lastName })); setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), false)); }} onBlur={(lastName) => setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), true))} />
          <TextInput label={text.email} type="email" required dir="ltr" disabled={Boolean(editing)} value={form.email} error={issueText(issues.email, text)} onChange={(email) => { setForm((current) => ({ ...current, email })); setIssues((current) => paintIssue(current, 'email', emailIssue(email, !editing), false)); }} onBlur={(email) => setIssues((current) => paintIssue(current, 'email', emailIssue(email, !editing), true))} />
          {editing ? <p>{text.emailLockedHint}</p> : <p className="dk-muted">{text.parentInviteHint}</p>}
          <TextInput label={text.phone} type="tel" dir="ltr" value={form.phone} error={issueText(issues.phone, text)} onChange={(phone) => { setForm((current) => ({ ...current, phone })); setIssues((current) => paintIssue(current, 'phone', phoneIssue(phone), false)); }} onBlur={(phone) => setIssues((current) => paintIssue(current, 'phone', phoneIssue(phone), true))} />
          {census.formError ? <p className="dk-error" role="alert">{census.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={census.pending} aria-busy={census.pending}>{census.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <FormDialog open={linkFor !== null} title={text.linkChild} onClose={() => setLinkFor(null)}>
        <form className="dk-form" noValidate onSubmit={saveLink}>
          <SelectInput label={text.student} required value={link.studentId} error={issueText(linkIssue, text)} onChange={(studentId) => { setLink({ ...link, studentId }); setLinkIssue((current) => current ? selectIssue(studentId) : undefined); }} onBlur={(studentId) => setLinkIssue(selectIssue(studentId))}>
            <option value="">{text.unavailable}</option>
            {students.data?.items.filter((student) => !linkParent?.children.some((child) => child.studentId === student.id)).map((student) => <option key={student.id} value={student.id}>{student.firstName} {student.lastName}</option>)}
          </SelectInput>
          <SelectInput label={text.relationship} value={link.relationship} onChange={(relationship) => setLink({ ...link, relationship })}>
            {['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER'].map((value) => <option key={value} value={value}>{recordLabel(value, locale)}</option>)}
          </SelectInput>
          <label><input type="checkbox" checked={link.canRequestPickup} onChange={(event) => setLink({ ...link, canRequestPickup: event.target.checked })} /> {text.canRequest}</label>
          {census.formError ? <p className="dk-error" role="alert">{census.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={census.pending} aria-busy={census.pending}>{census.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <ConfirmationDialog
        open={unlink !== null}
        danger
        pending={census.pending}
        title={unlink ? namedText(text.unlinkAsk, unlink.parent, unlink.student) : text.unlinkTitle}
        body={unlink ? namedText(text.unlinkNamed, unlink.parent, unlink.student) : text.unlinkBody}
        confirmLabel={text.unlinkLink}
        cancelLabel={text.cancel}
        onClose={() => { if (!census.pending) setUnlink(null); }}
        onConfirm={() => { if (unlink) void removeLink(unlink.id); }}
      />
    </div>
  );
}

function namedText(template: string, parent: string, student: string) {
  const parts = template.split(/\{parent\}|\{student\}/);
  const tokens = [...template.matchAll(/\{(parent|student)\}/g)].map((match) => match[1]);
  return parts.flatMap((part, index) => {
    const token = tokens[index];
    const name = token === 'parent' ? parent : token === 'student' ? student : '';
    return [
      part ? <span key={`text-${index}`}>{part}</span> : null,
      name ? <bdi key={`${token}-${index}`} dir="auto">{name}</bdi> : null,
    ];
  });
}

function ParentDetails({
  parent,
  locale,
  pending,
  failedLink,
  error,
  onRetry,
  onUnlink,
}: {
  parent: Parent;
  locale: 'fr' | 'ar';
  pending: boolean;
  failedLink: string | null;
  error: string;
  onRetry: (child: Child) => void;
  onUnlink: (child: Child) => void;
}) {
  const { text } = useDash();
  const contactId = useId();
  const childrenId = useId();
  const countLabel = (parent.children.length === 1 ? text.studentCountOne : text.studentCount).replaceAll('{count}', String(parent.children.length));
  return (
    <>
      <section className="dk-parent-section" aria-labelledby={contactId}>
        <h3 id={contactId}>{text.coordinates}</h3>
        <dl className="dk-parent-contacts">
          <div>
            <dt>{text.email}</dt>
            <dd><span className="dk-parent-email" dir="ltr" title={parent.email}>{parent.email}</span></dd>
          </div>
          <div>
            <dt>{text.phone}</dt>
            <dd>
              {parent.phone
                ? <span className="dk-parent-phone" dir="ltr" title={parent.phone}>{parent.phone}</span>
                : <span className="dk-quiet">{text.unavailable}</span>}
            </dd>
          </div>
        </dl>
      </section>
      <section className="dk-parent-section" aria-labelledby={childrenId} aria-busy={pending}>
        <div className="dk-parent-section-head">
          <h3 id={childrenId}>{text.linkedChildren}</h3>
          <span className="dk-parent-count">{countLabel}</span>
        </div>
        {parent.children.length === 0 ? <p className="dk-parent-empty">{text.noChildren}</p> : (
          <ul className="dk-parent-links">
            {parent.children.map((child) => {
              const mark = readableNameInitials(child.studentName);
              return (
              <li key={child.linkId}>
                <span className="dk-parent-link-mark" aria-hidden="true">{mark}</span>
                <div className="dk-parent-link-copy">
                  <strong dir="auto">{child.studentName}</strong>
                  <dl className="dk-parent-facts">
                    <div>
                      <dt>{text.relationLabel}</dt>
                      <dd>{recordLabel(child.relationship, locale)}</dd>
                    </div>
                    <div>
                      <dt>{text.pickupPermission}</dt>
                      <dd>
                        <span className={`dk-badge ${child.canRequestPickup ? 's-active' : 's-cancelled'}`}>
                          {child.canRequestPickup ? text.canPickup : text.cannotPickup}
                        </span>
                      </dd>
                    </div>
                  </dl>
                </div>
                <button className="dk-parent-unlink" type="button" aria-label={`${text.unlinkLink} ${child.studentName}`} disabled={pending} onClick={() => onUnlink(child)}>
                  {text.unlinkLink}
                </button>
                {failedLink === child.linkId && error ? (
                  <div className="dk-link-error" role="alert">
                    <p>{error}</p>
                    <button className="dk-btn ghost" type="button" disabled={pending} onClick={() => onRetry(child)}>{text.retry}</button>
                  </div>
                ) : null}
              </li>
              );
            })}
          </ul>
        )}
      </section>
      <ParentScrollCue watch={`${parent.id}:${parent.children.length}`} />
    </>
  );
}

function ParentScrollCue({ watch }: { watch: string }) {
  const marker = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = marker.current?.closest('.dk-dialog-body');
    if (!(body instanceof HTMLElement)) return;
    const update = () => {
      const more = body.scrollHeight - body.scrollTop - body.clientHeight > 8;
      if (body.dataset.more !== (more ? 'true' : 'false')) body.dataset.more = more ? 'true' : 'false';
    };
    update();
    const frame = window.requestAnimationFrame(update);
    const observer = new ResizeObserver(update);
    observer.observe(body);
    for (const child of body.children) observer.observe(child);
    body.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      body.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      delete body.dataset.more;
    };
  }, [watch]);
  return <div ref={marker} className="dk-parent-scroll-cue" aria-hidden="true" />;
}
