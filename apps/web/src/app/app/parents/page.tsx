'use client';

import { useEffect, useState } from 'react';
import { emailIssue, focusInvalid, hasIssues, issueText, nameIssue, paintIssue, personIssues, phoneIssue, selectIssue, type Issue } from '@/components/app/form-rules';
import { parentSaveRequest } from '@/components/app/parent-form';
import { recordLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { DirectorySkeleton } from '@/components/app/skeleton';
import { ConfirmationDialog, DataTable, DetailsDialog, EmptyState, ErrorState, FormDialog, PageHeader, RowAction, SearchBar, SelectInput, StatusBadge, TextInput } from '@/components/app/ui';

type Child = { linkId: string; studentId: string; studentName: string; relationship: string; canRequestPickup: boolean };
type Parent = { id: string; firstName: string; lastName: string; email: string; phone: string | null; status: string; children: Child[] };
type Student = { id: string; firstName: string; lastName: string };

const blank = { firstName: '', lastName: '', email: '', phone: '' };

export default function ParentsPage() {
  const { locale, text } = useDash();
  const admin = useAdmin();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState<string | null>(null);
  useEffect(() => {
    const next = new URLSearchParams(window.location.search).get('q')?.trim() ?? '';
    setQuery(next);
    setSubmitted(next);
  }, []);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const [unlink, setUnlink] = useState<{ id: string; name: string } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [link, setLink] = useState({ studentId: '', relationship: 'MOTHER', canRequestPickup: true });
  const [issues, setIssues] = useState<Partial<Record<'firstName' | 'lastName' | 'email' | 'phone', Issue>>>({});
  const [linkIssue, setLinkIssue] = useState<Issue | undefined>();
  const records = useRecords<{ items: Parent[] }>(submitted === null ? '' : `/directory/parents${submitted ? `?q=${encodeURIComponent(submitted)}` : ''}`);
  const students = useRecords<{ items: Student[] }>('/directory/students');

  function openParent(parent?: Parent): void {
    setIssues({});
    records.clearError();
    setEditing(parent?.id ?? null);
    setForm(parent ? { firstName: parent.firstName, lastName: parent.lastName, email: parent.email, phone: parent.phone ?? '' } : blank);
    setOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    records.clearError();
    const trimmed = { ...form, firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), phone: form.phone.trim() };
    setForm(trimmed);
    const next = personIssues({ ...trimmed, emailRequired: !editing });
    setIssues(next);
    if (hasIssues(next)) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const request = parentSaveRequest(editing, trimmed);
    const ok = await records.mutate(request.path, request.method, request.body, editing ? text.parentUpdated : text.parentAdded);
    if (ok) setOpen(false);
  }

  async function saveLink(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    if (!linkFor) return;
    records.clearError();
    const issue = selectIssue(link.studentId);
    setLinkIssue(issue);
    if (issue) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const ok = await records.mutate('/directory/parent-links', 'POST', { parentUserId: linkFor, studentId: link.studentId, relationship: link.relationship, canRequestPickup: link.canRequestPickup }, text.parentLinked);
    if (ok) setLinkFor(null);
  }

  const focus = records.data?.items.find((parent) => parent.id === focusId) ?? null;

  if (records.error && !records.data) return <ErrorState message={records.error} retry={text.retry} onRetry={records.reload} />;
  if (!records.data || admin === null) {
    return (
      <>
        <PageHeader title={text.pages['/app/parents']} lede={text.parentsLede} />
        <DirectorySkeleton label={text.loading} columns={5} filters={1} />
      </>
    );
  }
  if (!admin) return <ErrorState message={text.actionFailed} retry={text.retry} onRetry={() => undefined} />;

  return (
    <>
      <PageHeader title={text.pages['/app/parents']} lede={text.parentsLede}>
        <button className="dk-btn" type="button" onClick={() => openParent()}>{text.newParent}</button>
      </PageHeader>
      <SearchBar label={text.search} placeholder={text.search} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
      {records.data.items.length === 0 ? <EmptyState icon="parents">{text.noParents}</EmptyState> : (
        <DataTable
          columns={[text.parent, text.contact, text.status, text.children, text.actions]}
          empty={text.noParents}
          rows={records.data.items.map((parent) => ({
            id: parent.id,
            cells: [
              `${parent.firstName} ${parent.lastName}`,
              <span className="dk-stack-text" key={`${parent.id}-contact`}><span dir="ltr">{parent.email}</span>{parent.phone ? <span dir="ltr">{parent.phone}</span> : null}</span>,
              <StatusBadge key={`${parent.id}-status`} status={parent.status} label={recordLabel(parent.status, locale)} />,
              parent.children.length === 0 ? text.noChildren : parent.children.map((child) => `${child.studentName} (${recordLabel(child.relationship, locale)})`).join(locale === 'ar' ? '، ' : ', '),
              <span className="dk-row-actions" key={parent.id}>
                <RowAction label={text.edit} icon="edit" onClick={() => openParent(parent)} />
                <RowAction label={text.linkChild} icon="link" onClick={() => { setLinkIssue(undefined); records.clearError(); setLink({ studentId: '', relationship: 'MOTHER', canRequestPickup: true }); setLinkFor(parent.id); }} />
                <RowAction label={text.manageLinks} icon="manage" onClick={() => setFocusId(parent.id)} />
              </span>,
            ],
          }))}
        />
      )}
      <DetailsDialog open={focus !== null} title={focus ? `${focus.firstName} ${focus.lastName}` : text.manageLinks} onClose={() => setFocusId(null)}>
        {focus ? (
          <>
            <p className="dk-muted">{text.parentsLede}</p>
            {focus.children.length === 0 ? <EmptyState icon="students">{text.noChildren}</EmptyState> : (
              <ul className="dk-mini">
                {focus.children.map((child) => (
                  <li key={child.linkId}>
                    <strong>{child.studentName}</strong>
                    <span>{recordLabel(child.relationship, locale)}</span>
                    <span>{child.canRequestPickup ? text.yes : text.no}</span>
                    <button className="dk-btn ghost" type="button" onClick={() => setUnlink({ id: child.linkId, name: child.studentName })}>{text.unlinkLink}</button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </DetailsDialog>
      <FormDialog open={open} title={editing ? text.edit : text.newParent} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <TextInput label={text.firstName} required value={form.firstName} error={issueText(issues.firstName, text)} onChange={(firstName) => { setForm((current) => ({ ...current, firstName })); setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), false)); }} onBlur={(firstName) => setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), true))} />
          <TextInput label={text.lastName} required value={form.lastName} error={issueText(issues.lastName, text)} onChange={(lastName) => { setForm((current) => ({ ...current, lastName })); setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), false)); }} onBlur={(lastName) => setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), true))} />
          <TextInput label={text.email} type="email" required dir="ltr" disabled={Boolean(editing)} value={form.email} error={issueText(issues.email, text)} onChange={(email) => { setForm((current) => ({ ...current, email })); setIssues((current) => paintIssue(current, 'email', emailIssue(email, !editing), false)); }} onBlur={(email) => setIssues((current) => paintIssue(current, 'email', emailIssue(email, !editing), true))} />
          {editing ? <p>{text.emailLockedHint}</p> : null}
          <TextInput label={text.phone} type="tel" dir="ltr" value={form.phone} error={issueText(issues.phone, text)} onChange={(phone) => { setForm((current) => ({ ...current, phone })); setIssues((current) => paintIssue(current, 'phone', phoneIssue(phone), false)); }} onBlur={(phone) => setIssues((current) => paintIssue(current, 'phone', phoneIssue(phone), true))} />
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <FormDialog open={linkFor !== null} title={text.linkChild} onClose={() => setLinkFor(null)}>
        <form className="dk-form" noValidate onSubmit={saveLink}>
          <SelectInput label={text.student} required value={link.studentId} error={issueText(linkIssue, text)} onChange={(studentId) => { setLink({ ...link, studentId }); setLinkIssue((current) => current ? selectIssue(studentId) : undefined); }} onBlur={(studentId) => setLinkIssue(selectIssue(studentId))}>
            <option value="">{text.unavailable}</option>
            {students.data?.items.filter((student) => !records.data?.items.find((parent) => parent.id === linkFor)?.children.some((child) => child.studentId === student.id)).map((student) => <option key={student.id} value={student.id}>{student.firstName} {student.lastName}</option>)}
          </SelectInput>
          <SelectInput label={text.relationship} value={link.relationship} onChange={(relationship) => setLink({ ...link, relationship })}>
            {['MOTHER', 'FATHER', 'GUARDIAN', 'OTHER'].map((value) => <option key={value} value={value}>{recordLabel(value, locale)}</option>)}
          </SelectInput>
          <label><input type="checkbox" checked={link.canRequestPickup} onChange={(event) => setLink({ ...link, canRequestPickup: event.target.checked })} /> {text.canRequest}</label>
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <ConfirmationDialog
        open={unlink !== null}
        title={unlink ? `${text.unlinkLink} ${unlink.name}` : text.unlinkTitle}
        body={text.unlinkBody}
        confirmLabel={text.unlinkLink}
        cancelLabel={text.cancel}
        onClose={() => setUnlink(null)}
        onConfirm={() => {
          if (unlink) void records.mutate(`/directory/parent-links/${unlink.id}`, 'DELETE', undefined, text.parentUnlinked).then((ok) => { if (ok) setUnlink(null); });
        }}
      />
    </>
  );
}
