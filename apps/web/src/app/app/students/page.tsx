'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { ClassMultiSelect } from '@/components/app/class-multi-select';
import { birthIssue, focusInvalid, hasIssues, issueText, nameIssue, notesIssue, paintIssue, studentIssues, type Issue } from '@/components/app/form-rules';
import { recordLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { DirectorySkeleton } from '@/components/app/skeleton';
import { AreaInput, ConfirmationDialog, DataTable, EmptyState, ErrorState, FilterBar, FormDialog, PageHeader, RowAction, SearchBar, SelectInput, StatusBadge, TextInput } from '@/components/app/ui';

type Student = {
  id: string;
  firstName: string;
  lastName: string;
  status: string;
  dateOfBirth: string | null;
  notes: string | null;
  classes: { enrollmentId: string; id: string; name: string }[];
  parents: { linkId: string; name: string; relationship: string; email: string; phone: string | null }[];
};
type Course = { id: string; name: string; status: string };

const empty = { firstName: '', lastName: '', dateOfBirth: '', status: 'ACTIVE', notes: '', classIds: [] as string[] };

export default function StudentsPage() {
  const { locale, text } = useDash();
  const classLabelId = useId();
  const router = useRouter();
  const admin = useAdmin();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [status, setStatus] = useState('');
  const [classId, setClassId] = useState('');
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [issues, setIssues] = useState<Partial<Record<'firstName' | 'lastName' | 'dateOfBirth' | 'notes', Issue>>>({});
  const params = new URLSearchParams();
  if (submitted) params.set('q', submitted);
  if (status) params.set('status', status);
  if (classId) params.set('classId', classId);
  const suffix = params.toString();
  const records = useRecords<{ items: Student[] }>(`/directory/students${suffix ? `?${suffix}` : ''}`);
  const classes = useRecords<{ items: Course[] }>('/directory/classes');

  function edit(student?: Student): void {
    setIssues({});
    records.clearError();
    setEditing(student?.id ?? null);
    setForm(student ? { firstName: student.firstName, lastName: student.lastName, dateOfBirth: student.dateOfBirth ?? '', status: student.status, notes: student.notes ?? '', classIds: student.classes.map((course) => course.id) } : empty);
    setOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    records.clearError();
    const trimmed = { ...form, firstName: form.firstName.trim(), lastName: form.lastName.trim(), notes: form.notes.trim() };
    setForm(trimmed);
    const next = studentIssues(trimmed);
    setIssues(next);
    if (hasIssues(next)) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const ok = await records.mutate(editing ? `/directory/students/${editing}` : '/directory/students', editing ? 'PATCH' : 'POST', {
      firstName: trimmed.firstName,
      lastName: trimmed.lastName,
      dateOfBirth: trimmed.dateOfBirth || null,
      status: trimmed.status,
      notes: trimmed.notes || null,
      classIds: trimmed.classIds,
    }, editing ? text.studentUpdated : text.studentAdded);
    if (ok) setOpen(false);
  }

  if (records.error && !records.data) return <ErrorState message={records.error} retry={text.retry} onRetry={records.reload} />;
  if (!records.data) {
    return (
      <>
        <PageHeader title={text.pages['/app/students']} lede={text.studentsLede} />
        <DirectorySkeleton label={text.loading} columns={5} filters={3} />
      </>
    );
  }

  return (
    <>
      <PageHeader title={text.pages['/app/students']} lede={text.studentsLede}>
        {admin ? <button className="dk-btn" type="button" onClick={() => edit()}>{text.newStudent}</button> : null}
      </PageHeader>
      <FilterBar>
        <SearchBar label={text.search} placeholder={text.search} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
        <select aria-label={text.status} value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">{text.allStatuses}</option>
          <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
          <option value="INACTIVE">{recordLabel('INACTIVE', locale)}</option>
        </select>
        <select aria-label={text.className} value={classId} onChange={(event) => setClassId(event.target.value)}>
          <option value="">{text.allClasses}</option>
          {classes.data?.items.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
        </select>
      </FilterBar>
      {records.data.items.length === 0 ? <EmptyState icon="students">{text.noStudents}</EmptyState> : (
        <DataTable
          columns={[text.name, text.className, text.parent, text.status, text.actions]}
          empty={text.noStudents}
          rows={records.data.items.map((student) => ({
            id: student.id,
            cells: [
              <Link key={student.id} className="dk-name-link" title={`${student.firstName} ${student.lastName}`} href={`/app/students/${student.id}`}>{student.firstName} {student.lastName}</Link>,
              student.classes.map((course) => course.name).join(locale === 'ar' ? '، ' : ', ') || text.unavailable,
              student.parents.map((parent) => parent.name).join(', ') || text.unavailable,
              <StatusBadge key={`${student.id}-status`} status={student.status} label={recordLabel(student.status, locale)} />,
              <span className="dk-row-actions" key={student.id}>
                <RowAction label={text.details} icon="view" onClick={() => router.push(`/app/students/${student.id}`)} />
                {admin ? <RowAction label={text.edit} icon="edit" onClick={() => edit(student)} /> : null}
                {admin ? <RowAction label={text.archive} icon="archive" danger onClick={() => setArchiveId(student.id)} /> : null}
              </span>,
            ],
          }))}
        />
      )}
      <FormDialog open={open} title={editing ? text.edit : text.newStudent} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <TextInput label={text.firstName} required value={form.firstName} error={issueText(issues.firstName, text)} onChange={(firstName) => { setForm((current) => ({ ...current, firstName })); setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), false)); }} onBlur={(firstName) => setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), true))} />
          <TextInput label={text.lastName} required value={form.lastName} error={issueText(issues.lastName, text)} onChange={(lastName) => { setForm((current) => ({ ...current, lastName })); setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), false)); }} onBlur={(lastName) => setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), true))} />
          <TextInput label={text.birth} type="date" dir="ltr" value={form.dateOfBirth} error={issueText(issues.dateOfBirth, text)} onChange={(dateOfBirth) => { setForm((current) => ({ ...current, dateOfBirth })); setIssues((current) => paintIssue(current, 'dateOfBirth', birthIssue(dateOfBirth), false)); }} onBlur={(dateOfBirth) => setIssues((current) => paintIssue(current, 'dateOfBirth', birthIssue(dateOfBirth), true))} />
          <SelectInput label={text.status} value={form.status} onChange={(status) => setForm({ ...form, status })}>
            <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
            <option value="INACTIVE">{recordLabel('INACTIVE', locale)}</option>
          </SelectInput>
          <div>
            <span className="dk-multi-label" id={classLabelId}>{text.assigned}</span>
            <ClassMultiSelect labelId={classLabelId} options={classes.data?.items ?? []} value={form.classIds} loading={!classes.data && !classes.error} onChange={(classIds) => setForm((current) => ({ ...current, classIds }))} />
          </div>
          <AreaInput label={text.notes} value={form.notes} error={issueText(issues.notes, text)} onChange={(notes) => { setForm((current) => ({ ...current, notes })); setIssues((current) => paintIssue(current, 'notes', notesIssue(notes), false)); }} onBlur={(notes) => setIssues((current) => paintIssue(current, 'notes', notesIssue(notes), true))} />
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <ConfirmationDialog
        open={archiveId !== null}
        title={text.archiveStudent}
        body={text.archiveStudentBody}
        confirmLabel={text.archive}
        cancelLabel={text.cancel}
        onClose={() => setArchiveId(null)}
        onConfirm={() => {
          if (archiveId) void records.mutate(`/directory/students/${archiveId}`, 'DELETE', undefined, text.studentArchived).then((ok) => { if (ok) setArchiveId(null); });
        }}
      />
    </>
  );
}
