'use client';

import { useState } from 'react';
import { classIssues, focusInvalid, hasIssues, issueText, nameIssue, paintIssue, selectIssue, type Issue } from '@/components/app/form-rules';
import { recordLabel, weekdayLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { DirectorySkeleton } from '@/components/app/skeleton';
import { ConfirmationDialog, DataTable, EmptyState, ErrorState, FilterBar, FormDialog, PageHeader, RowAction, SearchBar, SelectInput, StatusBadge, TextInput } from '@/components/app/ui';

type Course = {
  id: string;
  name: string;
  subject: string | null;
  status: string;
  students: { enrollmentId: string; studentId: string; name: string }[];
  teachers: { assignmentId: string; teacherUserId: string; name: string }[];
};
type Student = { id: string; firstName: string; lastName: string };
type Teacher = { id: string; firstName: string; lastName: string; status: string };
type Slot = { id: string; classId: string; weekday: string; startTime: string; endTime: string };
const blank = { name: '', subject: '' };

export default function ClassesPage() {
  const { locale, text } = useDash();
  const admin = useAdmin();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [target, setTarget] = useState<Course | null>(null);
  const [studentId, setStudentId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [drop, setDrop] = useState<{ kind: 'student' | 'teacher'; id: string; name: string } | null>(null);
  const [issues, setIssues] = useState<Partial<Record<'name' | 'subject', Issue>>>({});
  const [enrollIssue, setEnrollIssue] = useState<Issue | undefined>();
  const [teacherIssue, setTeacherIssue] = useState<Issue | undefined>();
  const params = new URLSearchParams();
  if (submitted) params.set('q', submitted);
  if (status) params.set('status', status);
  const records = useRecords<{ items: Course[] }>(`/directory/classes${params.toString() ? `?${params}` : ''}`);
  const schedules = useRecords<{ items: Slot[] }>('/directory/schedules');
  const students = useRecords<{ items: Student[] }>(admin ? '/directory/students' : '/operations/students');
  const teachers = useRecords<{ items: Teacher[] }>(admin ? '/directory/teachers' : '/operations/teachers');

  function openClass(course?: Course): void {
    setIssues({});
    records.clearError();
    setEditing(course?.id ?? null);
    setForm(course ? { name: course.name, subject: course.subject ?? '' } : blank);
    setOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    records.clearError();
    const trimmed = { name: form.name.trim(), subject: form.subject.trim() };
    setForm(trimmed);
    const next = classIssues(trimmed);
    setIssues(next);
    if (hasIssues(next)) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const body = { name: trimmed.name, subject: trimmed.subject || null };
    const ok = await records.mutate(editing ? `/directory/classes/${editing}` : '/directory/classes', editing ? 'PATCH' : 'POST', body, editing ? text.classUpdated : text.classAdded);
    if (ok) setOpen(false);
  }

  if (records.error && !records.data) return <ErrorState message={records.error} retry={text.retry} onRetry={records.reload} />;
  if (!records.data) {
    return (
      <>
        <PageHeader title={text.pages['/app/classes']} lede={text.classesLede} />
        <DirectorySkeleton label={text.loading} columns={7} filters={2} />
      </>
    );
  }

  const live = target ? records.data.items.find((course) => course.id === target.id) ?? target : null;

  return (
    <>
      <PageHeader title={text.pages['/app/classes']} lede={text.classesLede}>
        {admin ? <button className="dk-btn" type="button" onClick={() => openClass()}>{text.newClass}</button> : null}
      </PageHeader>
      <FilterBar>
        <SearchBar label={text.search} placeholder={text.search} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
        <select aria-label={text.status} value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">{text.allStatuses}</option>
          <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
          <option value="ARCHIVED">{recordLabel('ARCHIVED', locale)}</option>
        </select>
      </FilterBar>
      {records.data.items.length === 0 ? <EmptyState icon="classes">{text.noClasses}</EmptyState> : (
        <DataTable
          columns={[text.className, text.subject, text.enrolled, text.teachers, text.scheduleCount, text.status, text.actions]}
          empty={text.noClasses}
          rows={records.data.items.map((course) => ({
            id: course.id,
            cells: [
              course.name,
              course.subject ?? text.unavailable,
              String(course.students.length),
              course.teachers.map((teacher) => teacher.name).join(locale === 'ar' ? '، ' : ', ') || text.unavailable,
              <SlotList key={`${course.id}-slots`} slots={(schedules.data?.items ?? []).filter((slot) => slot.classId === course.id)} locale={locale} empty={text.unavailable} />,
              <StatusBadge key={`${course.id}-status`} status={course.status} label={recordLabel(course.status, locale)} />,
              admin ? (
                <span className="dk-row-actions" key={course.id}>
                  <RowAction label={text.edit} icon="edit" onClick={() => openClass(course)} />
                  <RowAction label={text.details} icon="view" onClick={() => setTarget(course)} />
                  {course.status === 'ACTIVE' ? <RowAction label={text.archive} icon="archive" danger onClick={() => setArchiveId(course.id)} /> : null}
                </span>
              ) : text.unavailable,
            ],
          }))}
        />
      )}
      <FormDialog open={open} title={editing ? text.edit : text.newClass} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <TextInput label={text.name} required value={form.name} error={issueText(issues.name, text)} onChange={(name) => { setForm((current) => ({ ...current, name })); setIssues((current) => paintIssue(current, 'name', nameIssue(name), false)); }} onBlur={(name) => setIssues((current) => paintIssue(current, 'name', nameIssue(name), true))} />
          <TextInput label={text.subject} value={form.subject} error={issueText(issues.subject, text)} onChange={(subject) => { setForm((current) => ({ ...current, subject })); setIssues((current) => paintIssue(current, 'subject', subject.trim() ? nameIssue(subject) : undefined, false)); }} onBlur={(subject) => setIssues((current) => paintIssue(current, 'subject', subject.trim() ? nameIssue(subject) : undefined, true))} />
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <FormDialog open={live !== null} wide backdrop="safe" title={live?.name ?? text.details} onClose={() => setTarget(null)}>
        {live ? (
          <div className="dk-form">
            <p>{text.enrolled}: {live.students.length} — {live.students.map((student) => student.name).join(locale === 'ar' ? '، ' : ', ') || text.unavailable}</p>
            <p>{text.teachers}: {live.teachers.map((teacher) => teacher.name).join(locale === 'ar' ? '، ' : ', ') || text.unavailable}</p>
            <form className="dk-form" noValidate onSubmit={(event) => {
              event.preventDefault();
              const formNode = event.currentTarget;
              const issue = selectIssue(studentId);
              setEnrollIssue(issue);
              if (issue) {
                requestAnimationFrame(() => focusInvalid(formNode));
                return;
              }
              void records.mutate('/directory/enrollments', 'POST', { classId: live.id, studentId }, text.enrollmentAdded).then((ok) => { if (ok) setStudentId(''); });
            }}>
              <SelectInput label={text.enroll} required value={studentId} error={issueText(enrollIssue, text)} onChange={(value) => { setStudentId(value); setEnrollIssue((current) => current ? selectIssue(value) : undefined); }} onBlur={(value) => setEnrollIssue(selectIssue(value))}>
                <option value="">{text.unavailable}</option>
                {students.data?.items.filter((student) => !live.students.some((enrolled) => enrolled.studentId === student.id)).map((student) => <option key={student.id} value={student.id}>{student.firstName} {student.lastName}</option>)}
              </SelectInput>
              <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
            </form>
            <form className="dk-form" noValidate onSubmit={(event) => {
              event.preventDefault();
              const formNode = event.currentTarget;
              const issue = selectIssue(teacherId);
              setTeacherIssue(issue);
              if (issue) {
                requestAnimationFrame(() => focusInvalid(formNode));
                return;
              }
              void records.mutate('/directory/teacher-classes', 'POST', { classId: live.id, teacherUserId: teacherId }, text.assignmentAdded).then((ok) => { if (ok) setTeacherId(''); });
            }}>
              <SelectInput label={text.assignTeacher} required value={teacherId} error={issueText(teacherIssue, text)} onChange={(value) => { setTeacherId(value); setTeacherIssue((current) => current ? selectIssue(value) : undefined); }} onBlur={(value) => setTeacherIssue(selectIssue(value))}>
                <option value="">{text.unavailable}</option>
                {teachers.data?.items.filter((teacher) => teacher.status !== 'INACTIVE' && !live.teachers.some((assigned) => assigned.teacherUserId === teacher.id)).map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.firstName} {teacher.lastName}</option>)}
              </SelectInput>
              <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
            </form>
            {live.students.map((student) => (
              <button key={student.enrollmentId} className="dk-btn ghost" type="button" onClick={() => setDrop({ kind: 'student', id: student.enrollmentId, name: student.name })}>{text.dropEnrollment} {student.name}</button>
            ))}
            {live.teachers.map((teacher) => (
              <button key={teacher.assignmentId} className="dk-btn ghost" type="button" onClick={() => setDrop({ kind: 'teacher', id: teacher.assignmentId, name: teacher.name })}>{text.unassign} {teacher.name}</button>
            ))}
            {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          </div>
        ) : null}
      </FormDialog>
      <ConfirmationDialog
        open={archiveId !== null}
        title={text.archiveClass}
        body={text.archiveClassBody}
        confirmLabel={text.archive}
        cancelLabel={text.cancel}
        onClose={() => setArchiveId(null)}
        onConfirm={() => {
          if (archiveId) void records.mutate(`/directory/classes/${archiveId}/archive`, 'POST', {}, text.classArchived).then((ok) => { if (ok) setArchiveId(null); });
        }}
      />
      <ConfirmationDialog
        open={drop !== null}
        title={drop?.kind === 'teacher' ? text.unassignTitle : text.unenrollTitle}
        body={drop?.kind === 'teacher' ? text.unassignBody : text.unenrollBody}
        confirmLabel={text.remove}
        cancelLabel={text.cancel}
        onClose={() => setDrop(null)}
        onConfirm={() => {
          if (!drop) return;
          const path = drop.kind === 'teacher' ? `/directory/teacher-classes/${drop.id}` : `/directory/enrollments/${drop.id}`;
          void records.mutate(path, 'DELETE', undefined, drop.kind === 'teacher' ? text.assignmentRemoved : text.enrollmentRemoved).then((ok) => { if (ok) setDrop(null); });
        }}
      />
    </>
  );
}

function SlotList({ slots, locale, empty }: { slots: Slot[]; locale: 'fr' | 'ar'; empty: string }) {
  if (slots.length === 0) return empty;
  return (
    <ul className="dk-mini">
      {slots.map((slot) => (
        <li key={slot.id}>
          <span>{weekdayLabel(slot.weekday, locale)}</span>
          <span dir="ltr">{slot.startTime} – {slot.endTime}</span>
        </li>
      ))}
    </ul>
  );
}
