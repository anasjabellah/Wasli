'use client';

import { useState } from 'react';
import { classIssues, focusInvalid, hasIssues, issueText, nameIssue, paintIssue, selectIssue, type Issue } from '@/components/app/form-rules';
import { Icon } from '@/components/app/icons';
import { recordLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { Skeleton, SkeletonRegion, StatsCardSkeleton } from '@/components/app/skeleton';
import { ConfirmationDialog, DetailsDialog, ErrorState, FilterBar, FormDialog, SearchBar, SelectInput, StatusBadge, TextInput } from '@/components/app/ui';
import { ClassCardList } from './class-cards';
import { sortSlots, subjectTone, type Course, type Slot, type Student, type Teacher } from './class-directory';
import { ClassProfile } from './class-profile';

const blank = { name: '', subject: '' };

export default function ClassesPage() {
  const { locale, text } = useDash();
  const admin = useAdmin();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [status, setStatus] = useState('');
  const [subject, setSubject] = useState('');
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [archiveId, setArchiveId] = useState<string | null>(null);
  const [target, setTarget] = useState<Course | null>(null);
  const [picker, setPicker] = useState<'student' | 'teacher' | null>(null);
  const [studentId, setStudentId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [drop, setDrop] = useState<{ kind: 'student' | 'teacher'; id: string; name: string } | null>(null);
  const [issues, setIssues] = useState<Partial<Record<'name' | 'subject', Issue>>>({});
  const [enrollIssue, setEnrollIssue] = useState<Issue | undefined>();
  const [teacherIssue, setTeacherIssue] = useState<Issue | undefined>();
  const params = new URLSearchParams();
  if (submitted) params.set('q', submitted);
  if (status) params.set('status', status);
  const census = useRecords<{ items: Course[] }>('/directory/classes');
  const records = useRecords<{ items: Course[] }>(`/directory/classes${params.toString() ? `?${params}` : ''}`);
  const schedules = useRecords<{ items: Slot[] }>('/directory/schedules');
  const students = useRecords<{ items: Student[] }>(admin ? '/directory/students' : '/operations/students');
  const teachers = useRecords<{ items: Teacher[] }>(admin ? '/directory/teachers' : '/operations/teachers');

  function refreshCensus(ok: boolean): boolean {
    if (ok) census.reload();
    return ok;
  }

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
    if (refreshCensus(ok)) setOpen(false);
  }

  const catalog = census.data?.items ?? [];
  const subjectSource = census.data?.items ?? records.data?.items ?? [];
  const subjects = [...new Set(subjectSource.map((course) => course.subject?.trim()).filter((value): value is string => Boolean(value)))].sort((left, right) => left.localeCompare(right, locale));
  const visible = (records.data?.items ?? []).filter((course) => !subject || course.subject?.trim() === subject);
  const filtering = Boolean(submitted || status || subject);
  const studentTotal = new Set(catalog.flatMap((course) => course.students.map((student) => student.studentId))).size;
  const teacherTotal = new Set(catalog.flatMap((course) => course.teachers.map((teacher) => teacher.teacherUserId))).size;
  const sessionTotal = schedules.data ? schedules.data.items.length : null;
  const focusCourse = target ? records.data?.items.find((course) => course.id === target.id) ?? target : null;
  const studentChoices = (students.data?.items ?? []).filter((student) => !focusCourse?.students.some((enrolled) => enrolled.studentId === student.id));
  const teacherChoices = (teachers.data?.items ?? []).filter((teacher) => teacher.status !== 'INACTIVE' && !focusCourse?.teachers.some((assigned) => assigned.teacherUserId === teacher.id));

  function openPicker(kind: 'student' | 'teacher'): void {
    records.clearError();
    if (kind === 'student') {
      setStudentId('');
      setEnrollIssue(undefined);
    } else {
      setTeacherId('');
      setTeacherIssue(undefined);
    }
    setPicker(kind);
  }

  return (
    <div className="dk-classes">
      <header className="dk-page-head">
        <div className="dk-classes-identity">
          <span className="dk-classes-mark"><Icon name="classes" size={22} /></span>
          <div>
            <h1>{text.pages['/app/classes']}</h1>
            <p>{text.classesLede}</p>
          </div>
        </div>
        {admin ? (
          <div className="dk-page-actions">
            <button className="dk-btn dk-classes-create" type="button" onClick={() => openClass()}>
              <Icon name="plus" size={16} />
              {text.newClass}
            </button>
          </div>
        ) : null}
      </header>

      {records.error && !records.data ? <ErrorState message={records.error} retry={text.retry} onRetry={records.reload} /> : null}
      {!records.data && !records.error ? (
        <SkeletonRegion label={text.loading}>
          <div className="dk-class-stats">
            <StatsCardSkeleton />
            <StatsCardSkeleton />
            <StatsCardSkeleton />
            <StatsCardSkeleton />
          </div>
          <div className="dk-class-grid">
            <article className="dk-class-card"><Skeleton className="dk-skel-line" /><Skeleton className="dk-skel-line short" /><Skeleton className="dk-skel-line" /></article>
            <article className="dk-class-card"><Skeleton className="dk-skel-line" /><Skeleton className="dk-skel-line short" /><Skeleton className="dk-skel-line" /></article>
            <article className="dk-class-card"><Skeleton className="dk-skel-line" /><Skeleton className="dk-skel-line short" /><Skeleton className="dk-skel-line" /></article>
          </div>
        </SkeletonRegion>
      ) : null}

      {records.data ? (
        <>
          <section className="dk-class-stats" aria-label={text.statClasses}>
            <ClassStat icon="classes" accent="blue" label={text.statClasses} value={census.data ? catalog.length : text.loading} />
            <ClassStat icon="students" accent="lime" label={text.statStudents} value={census.data ? studentTotal : text.loading} />
            <ClassStat icon="teachers" accent="violet" label={text.statTeachers} value={census.data ? teacherTotal : text.loading} />
            <ClassStat icon="schedules" accent="navy" label={text.scheduleCount} value={sessionTotal === null ? (schedules.error ? text.unavailable : text.loading) : sessionTotal} />
          </section>
          {records.error ? <p className="dk-error dk-classes-note" role="alert">{records.error}</p> : null}
          {census.error && !census.data ? <p className="dk-error dk-classes-note" role="alert">{census.error}</p> : null}
          {schedules.error && !schedules.data ? <p className="dk-error dk-classes-note" role="alert">{schedules.error}</p> : null}

          <FilterBar>
            <SearchBar label={text.searchClass} placeholder={text.searchClass} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
            <select aria-label={text.status} value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{text.allStatuses}</option>
              <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
              <option value="ARCHIVED">{recordLabel('ARCHIVED', locale)}</option>
            </select>
            <select aria-label={text.subject} value={subject} onChange={(event) => setSubject(event.target.value)}>
              <option value="">{text.allSubjects}</option>
              {subjects.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </FilterBar>

          <ClassCardList
            courses={visible}
            schedules={schedules.data}
            scheduleError={schedules.error}
            filtering={filtering}
            admin={admin === true}
            onCreate={() => openClass()}
            onOpen={setTarget}
            onEdit={openClass}
            onArchive={setArchiveId}
          />
        </>
      ) : null}

      <FormDialog open={open} title={editing ? text.edit : text.newClass} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <TextInput label={text.name} required value={form.name} error={issueText(issues.name, text)} onChange={(name) => { setForm((current) => ({ ...current, name })); setIssues((current) => paintIssue(current, 'name', nameIssue(name), false)); }} onBlur={(name) => setIssues((current) => paintIssue(current, 'name', nameIssue(name), true))} />
          <TextInput label={text.subject} value={form.subject} error={issueText(issues.subject, text)} onChange={(subjectValue) => { setForm((current) => ({ ...current, subject: subjectValue })); setIssues((current) => paintIssue(current, 'subject', subjectValue.trim() ? nameIssue(subjectValue) : undefined, false)); }} onBlur={(subjectValue) => setIssues((current) => paintIssue(current, 'subject', subjectValue.trim() ? nameIssue(subjectValue) : undefined, true))} />
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <DetailsDialog
        open={target !== null}
        panelClass="dk-class-profile"
        wide={false}
        title={focusCourse?.name ?? text.details}
        mark={<Icon name="classes" size={18} />}
        meta={focusCourse ? (
          <span className="dk-assign-badges">
            {focusCourse.subject ? <span className={`dk-subject tone-${subjectTone(focusCourse.subject)}`}>{focusCourse.subject}</span> : null}
            <StatusBadge status={focusCourse.status} label={recordLabel(focusCourse.status, locale)} />
          </span>
        ) : null}
        onClose={() => { setTarget(null); setPicker(null); }}
      >
        {focusCourse ? (
          <ClassProfile
            course={focusCourse}
            slots={schedules.data ? sortSlots(schedules.data.items.filter((slot) => slot.classId === focusCourse.id)) : null}
            scheduleError={schedules.error}
            students={students.data?.items ?? []}
            teachers={teachers.data?.items ?? []}
            locale={locale}
            admin={admin === true}
            formError={picker ? '' : records.formError}
            onAddStudent={() => openPicker('student')}
            onAddTeacher={() => openPicker('teacher')}
            onDropStudent={(student) => setDrop({ kind: 'student', id: student.enrollmentId, name: student.name })}
            onDropTeacher={(teacher) => setDrop({ kind: 'teacher', id: teacher.assignmentId, name: teacher.name })}
          />
        ) : null}
      </DetailsDialog>
      <FormDialog open={picker === 'student'} title={text.enroll} onClose={() => setPicker(null)}>
        <form className="dk-form" noValidate onSubmit={(event) => {
          event.preventDefault();
          const formNode = event.currentTarget;
          const issue = selectIssue(studentId);
          setEnrollIssue(issue);
          if (issue || !focusCourse) {
            requestAnimationFrame(() => focusInvalid(formNode));
            return;
          }
          void records.mutate('/directory/enrollments', 'POST', { classId: focusCourse.id, studentId }, text.enrollmentAdded).then((ok) => { if (refreshCensus(ok)) { setStudentId(''); setPicker(null); } });
        }}>
          {studentChoices.length === 0 && students.data ? <p className="dk-class-help">{text.enrollNone}</p> : null}
          <SelectInput label={text.enroll} required value={studentId} error={issueText(enrollIssue, text)} onChange={(value) => { setStudentId(value); setEnrollIssue((current) => current ? selectIssue(value) : undefined); }} onBlur={(value) => setEnrollIssue(selectIssue(value))}>
            <option value="">{students.data ? text.unavailable : text.loading}</option>
            {studentChoices.map((student) => <option key={student.id} value={student.id}>{student.firstName} {student.lastName}</option>)}
          </SelectInput>
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn ghost" type="button" onClick={() => setPicker(null)}>{text.cancel}</button>
          <button className="dk-btn" type="submit" disabled={records.pending || studentChoices.length === 0} aria-busy={records.pending}>{records.pending ? text.loading : text.enroll}</button>
        </form>
      </FormDialog>
      <FormDialog open={picker === 'teacher'} title={text.assignTeacher} onClose={() => setPicker(null)}>
        <form className="dk-form" noValidate onSubmit={(event) => {
          event.preventDefault();
          const formNode = event.currentTarget;
          const issue = selectIssue(teacherId);
          setTeacherIssue(issue);
          if (issue || !focusCourse) {
            requestAnimationFrame(() => focusInvalid(formNode));
            return;
          }
          void records.mutate('/directory/teacher-classes', 'POST', { classId: focusCourse.id, teacherUserId: teacherId }, text.assignmentAdded).then((ok) => { if (refreshCensus(ok)) { setTeacherId(''); setPicker(null); } });
        }}>
          {teacherChoices.length === 0 && teachers.data ? <p className="dk-class-help">{text.assignNone}</p> : null}
          <SelectInput label={text.assignTeacher} required value={teacherId} error={issueText(teacherIssue, text)} onChange={(value) => { setTeacherId(value); setTeacherIssue((current) => current ? selectIssue(value) : undefined); }} onBlur={(value) => setTeacherIssue(selectIssue(value))}>
            <option value="">{teachers.data ? text.unavailable : text.loading}</option>
            {teacherChoices.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.firstName} {teacher.lastName}</option>)}
          </SelectInput>
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn ghost" type="button" onClick={() => setPicker(null)}>{text.cancel}</button>
          <button className="dk-btn" type="submit" disabled={records.pending || teacherChoices.length === 0} aria-busy={records.pending}>{records.pending ? text.loading : text.assignTeacher}</button>
        </form>
      </FormDialog>
      <ConfirmationDialog
        open={archiveId !== null}
        title={text.archiveClass}
        body={text.archiveClassBody}
        confirmLabel={text.archive}
        cancelLabel={text.cancel}
        onClose={() => setArchiveId(null)}
        onConfirm={() => {
          if (archiveId) void records.mutate(`/directory/classes/${archiveId}/archive`, 'POST', {}, text.classArchived).then((ok) => { if (refreshCensus(ok)) setArchiveId(null); });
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
          void records.mutate(path, 'DELETE', undefined, drop.kind === 'teacher' ? text.assignmentRemoved : text.enrollmentRemoved).then((ok) => { if (refreshCensus(ok)) setDrop(null); });
        }}
      />
    </div>
  );
}

function ClassStat({ icon, accent, label, value }: { icon: 'classes' | 'students' | 'teachers' | 'schedules'; accent: 'blue' | 'lime' | 'violet' | 'navy'; label: string; value: number | string }) {
  return (
    <article className="dk-stat">
      <span className={`dk-stat-icon ${accent}`}><Icon name={icon} size={18} /></span>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}
