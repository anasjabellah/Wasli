'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { academicLevelText } from '@/components/app/academic-level';
import { AcademicLevelOptions, AcademicLevelSelect } from '@/components/app/academic-level-field';
import { ClassMultiSelect } from '@/components/app/class-multi-select';
import { birthIssue, focusInvalid, hasIssues, issueText, nameIssue, notesIssue, paintIssue, studentIssues, type Issue } from '@/components/app/form-rules';
import { recordLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { Icon } from '@/components/app/icons';
import { DirectorySkeleton } from '@/components/app/skeleton';
import { StudentDirectory } from '@/components/app/student-directory';
import { studentCensus } from '@/components/app/student-page';
import { AreaInput, ConfirmationDialog, ErrorState, FormDialog, PageHeader, SearchBar, SelectInput, TextInput } from '@/components/app/ui';

type Student = {
  id: string;
  firstName: string;
  lastName: string;
  status: string;
  dateOfBirth: string | null;
  academicLevel: string | null;
  notes: string | null;
  classes: { enrollmentId: string; id: string; name: string }[];
  parents: { linkId: string; name: string; relationship: string; email: string; phone: string | null }[];
};
type Course = { id: string; name: string; status: string };

const empty = { firstName: '', lastName: '', dateOfBirth: '', academicLevel: '', status: 'ACTIVE', notes: '', classIds: [] as string[] };

export default function StudentsPage() {
  const { locale, text } = useDash();
  const classLabelId = useId();
  const levelLabelId = useId();
  const router = useRouter();
  const admin = useAdmin();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [status, setStatus] = useState('');
  const [classId, setClassId] = useState('');
  const [academicLevel, setAcademicLevel] = useState('');
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [issues, setIssues] = useState<Partial<Record<'firstName' | 'lastName' | 'dateOfBirth' | 'notes', Issue>>>({});
  const params = new URLSearchParams();
  if (submitted) params.set('q', submitted);
  if (status) params.set('status', status);
  if (classId) params.set('classId', classId);
  if (academicLevel) params.set('academicLevel', academicLevel);
  const suffix = params.toString();
  const records = useRecords<{ items: Student[] }>(`/directory/students${suffix ? `?${suffix}` : ''}`);
  const census = useRecords<{ items: Student[] }>('/directory/students');
  const classes = useRecords<{ items: Course[] }>('/directory/classes');

  function edit(student?: Student): void {
    setIssues({});
    records.clearError();
    setEditing(student?.id ?? null);
    setForm(student ? { firstName: student.firstName, lastName: student.lastName, dateOfBirth: student.dateOfBirth ?? '', academicLevel: student.academicLevel ?? '', status: student.status, notes: student.notes ?? '', classIds: student.classes.map((course) => course.id) } : empty);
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
      academicLevel: trimmed.academicLevel || null,
      status: trimmed.status,
      notes: trimmed.notes || null,
      classIds: trimmed.classIds,
    }, editing ? text.studentUpdated : text.studentAdded);
    if (ok) {
      setOpen(false);
      census.reload();
    }
  }

  if (records.error && !records.data) return <ErrorState message={records.error} retry={text.retry} onRetry={records.reload} />;
  if (!records.data) {
    return (
      <>
        <PageHeader title={text.pages['/app/students']} lede={text.studentsLede} />
        <DirectorySkeleton label={text.loading} columns={6} filters={4} />
      </>
    );
  }

  const population = studentCensus(census.data?.items ?? []);
  const censusReady = Boolean(census.data);
  const selectedClass = classes.data?.items.find((course) => course.id === classId)?.name;
  const selectedLevel = academicLevel ? academicLevelText(academicLevel, locale) : null;
  const filters = [
    submitted ? { key: 'q', label: submitted, clear: () => { setQuery(''); setSubmitted(''); } } : null,
    status ? { key: 'status', label: recordLabel(status, locale), clear: () => setStatus('') } : null,
    classId ? { key: 'class', label: selectedClass ?? text.className, clear: () => setClassId('') } : null,
    selectedLevel ? { key: 'level', label: selectedLevel, clear: () => setAcademicLevel('') } : null,
  ].filter((filter): filter is { key: string; label: string; clear: () => void } => filter !== null);

  return (
    <div className="dk-roster-page">
      <PageHeader meta={text.studentsKicker} title={text.pages['/app/students']} lede={text.studentsLede}>
        {admin ? <button className="dk-btn" type="button" onClick={() => edit()}>{text.newStudent}</button> : null}
      </PageHeader>
      <section className="dk-census" aria-label={text.studentsKicker}>
        <CensusStat icon="students" accent="blue" label={text.statTotal} value={censusReady ? population.total : text.unavailable} />
        <CensusStat icon="check" accent="lime" label={text.statActive} value={censusReady ? population.active : text.unavailable} />
        <CensusStat icon="deactivate" accent="navy" label={text.statInactive} value={censusReady ? population.inactive : text.unavailable} />
        <CensusStat icon="classes" accent="warm" label={text.statUnassigned} value={censusReady ? population.unassigned : text.unavailable} />
      </section>
      <section className="dk-roster">
        <div className="dk-roster-bar">
          <SearchBar label={text.searchStudents} placeholder={text.searchStudents} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
          <div className="dk-roster-filters">
            <select className="dk-roster-select" aria-label={text.status} title={status ? recordLabel(status, locale) : text.allStatuses} value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{text.allStatuses}</option>
              <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
              <option value="INACTIVE">{recordLabel('INACTIVE', locale)}</option>
            </select>
            <select className="dk-roster-select" aria-label={text.className} title={selectedClass ?? text.allClasses} value={classId} onChange={(event) => setClassId(event.target.value)}>
              <option value="">{text.allClasses}</option>
              {classes.data?.items.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
            </select>
            <select className="dk-roster-select" aria-label={text.academicLevel} title={selectedLevel ?? text.allAcademicLevels} value={academicLevel} onChange={(event) => setAcademicLevel(event.target.value)}>
              <AcademicLevelOptions locale={locale} emptyLabel={text.allAcademicLevels} />
            </select>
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
            <button className="dk-filter-clear" type="button" onClick={() => { setQuery(''); setSubmitted(''); setStatus(''); setClassId(''); setAcademicLevel(''); }}>{text.clearFilters}</button>
          </div>
        ) : null}
      <StudentDirectory
        students={records.data.items}
        queryKey={[submitted, status, classId, academicLevel].join('\n')}
        locale={locale}
        text={text}
        admin={admin === true}
        onOpen={(id) => router.push(`/app/students/${id}`)}
        onEdit={(student) => {
          const current = records.data?.items.find((item) => item.id === student.id);
          if (current) edit(current);
        }}
        onArchive={setArchiveId}
      />
      </section>
      <FormDialog open={open} title={editing ? text.edit : text.newStudent} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <TextInput label={text.firstName} required value={form.firstName} error={issueText(issues.firstName, text)} onChange={(firstName) => { setForm((current) => ({ ...current, firstName })); setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), false)); }} onBlur={(firstName) => setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), true))} />
          <TextInput label={text.lastName} required value={form.lastName} error={issueText(issues.lastName, text)} onChange={(lastName) => { setForm((current) => ({ ...current, lastName })); setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), false)); }} onBlur={(lastName) => setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), true))} />
          <TextInput label={text.birth} type="date" dir="ltr" value={form.dateOfBirth} error={issueText(issues.dateOfBirth, text)} onChange={(dateOfBirth) => { setForm((current) => ({ ...current, dateOfBirth })); setIssues((current) => paintIssue(current, 'dateOfBirth', birthIssue(dateOfBirth), false)); }} onBlur={(dateOfBirth) => setIssues((current) => paintIssue(current, 'dateOfBirth', birthIssue(dateOfBirth), true))} />
          <div>
            <span className="dk-multi-label" id={levelLabelId}>{text.academicLevel}</span>
            <AcademicLevelSelect labelId={levelLabelId} value={form.academicLevel} onChange={(academicLevel) => setForm((current) => ({ ...current, academicLevel }))} />
          </div>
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
          if (archiveId) {
            void records.mutate(`/directory/students/${archiveId}`, 'DELETE', undefined, text.studentArchived).then((ok) => {
              if (!ok) return;
              setArchiveId(null);
              census.reload();
            });
          }
        }}
      />
    </div>
  );
}

function CensusStat({
  icon,
  accent,
  label,
  value,
}: {
  icon: 'students' | 'check' | 'deactivate' | 'classes';
  accent: 'blue' | 'lime' | 'navy' | 'warm';
  label: string;
  value: number | string;
}) {
  return (
    <article>
      <span className={`dk-census-icon ${accent}`}><Icon name={icon} size={18} /></span>
      <strong>{value}</strong>
      <span className="dk-census-label">{label}</span>
    </article>
  );
}
