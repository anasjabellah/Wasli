'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { academicLevelText } from '@/components/app/academic-level';
import { AcademicLevelSelect } from '@/components/app/academic-level-field';
import { ClassMultiSelect } from '@/components/app/class-multi-select';
import { birthIssue, focusInvalid, hasIssues, issueText, nameIssue, notesIssue, paintIssue, studentIssues, type Issue } from '@/components/app/form-rules';
import { Icon, type IconName } from '@/components/app/icons';
import { formatClock, recordLabel, statusLabel, weekdayLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { PageHeaderSkeleton, SkeletonRegion, StatsCardSkeleton } from '@/components/app/skeleton';
import {
  activeEnrollmentCount,
  ageYears,
  enrollableClasses,
  formatProfileDate,
  initials,
  nameInitials,
  profileEvents,
  scheduleWindow,
  uniqueSchedules,
  type StudentClass,
  type StudentDetail,
  type StudentParent,
} from '@/components/app/student-profile';
import {
  AreaInput,
  ConfirmationDialog,
  DetailsDialog,
  EmptyState,
  ErrorState,
  FormDialog,
  RowAction,
  SelectInput,
  StatCard,
  StatusBadge,
  TextInput,
} from '@/components/app/ui';

type Course = { id: string; name: string; status: string };
type IssueField = 'firstName' | 'lastName' | 'dateOfBirth' | 'notes';

const empty = { firstName: '', lastName: '', dateOfBirth: '', academicLevel: '', status: 'ACTIVE', notes: '', classIds: [] as string[] };

export default function StudentDetailsPage() {
  const params = useParams<{ studentId: string }>();
  const studentId = typeof params.studentId === 'string' ? params.studentId : '';
  const router = useRouter();
  const { locale, text } = useDash();
  const admin = useAdmin();
  const canSeeParents = useCanSeeParents();
  const editClassLabelId = useId();
  const editLevelLabelId = useId();
  const addClassLabelId = useId();
  const records = useRecords<StudentDetail>(studentId ? `/directory/students/${studentId}` : '');
  const classes = useRecords<{ items: Course[] }>(admin ? '/directory/classes' : '');
  const [form, setForm] = useState(empty);
  const [issues, setIssues] = useState<Partial<Record<IssueField, Issue>>>({});
  const [open, setOpen] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [drop, setDrop] = useState<{ id: string; name: string } | null>(null);
  const [focusParent, setFocusParent] = useState<StudentParent | null>(null);
  const student = records.data && records.data.id === studentId ? records.data : null;
  const separator = locale === 'ar' ? '، ' : ', ';

  useEffect(() => {
    setOpen(false);
    setConfirmArchive(false);
    setEnrollOpen(false);
    setPicked([]);
    setDrop(null);
    setFocusParent(null);
  }, [studentId]);

  function edit(): void {
    if (!student) return;
    setIssues({});
    records.clearError();
    setForm({
      firstName: student.firstName,
      lastName: student.lastName,
      dateOfBirth: student.dateOfBirth ?? '',
      academicLevel: student.academicLevel ?? '',
      status: student.status,
      notes: student.notes ?? '',
      classIds: student.classes.map((course) => course.id),
    });
    setOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!student) return;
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
    const ok = await records.mutate(`/directory/students/${student.id}`, 'PATCH', {
      firstName: trimmed.firstName,
      lastName: trimmed.lastName,
      dateOfBirth: trimmed.dateOfBirth || null,
      academicLevel: trimmed.academicLevel || null,
      status: trimmed.status,
      notes: trimmed.notes || null,
      classIds: trimmed.classIds,
    }, text.studentUpdated);
    if (ok) setOpen(false);
  }

  function openEnroll(): void {
    records.clearError();
    setPicked([]);
    setEnrollOpen(true);
  }

  async function addClasses(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!student || records.pending) return;
    records.clearError();
    const existing = new Set(student.classes.map((course) => course.id));
    const unique = [...new Set(picked)].filter((id) => !existing.has(id));
    if (unique.length === 0) return;
    const done = new Set<string>();
    for (const classId of unique) {
      const ok = await records.mutate('/directory/enrollments', 'POST', { classId, studentId: student.id }, text.enrollmentAdded);
      if (!ok) {
        setPicked((current) => current.filter((id) => !done.has(id)));
        return;
      }
      done.add(classId);
    }
    setPicked([]);
    setEnrollOpen(false);
  }

  if (!studentId || (records.error && !student)) {
    return (
      <>
        <Link className="dk-btn ghost" href="/app/students">{text.backToStudents}</Link>
        <ErrorState message={records.error ?? text.actionFailed} retry={text.retry} onRetry={records.reload} />
      </>
    );
  }

  if (!student) {
    return (
      <SkeletonRegion label={text.loading}>
        <div className="dk-student">
          <PageHeaderSkeleton />
          <div className="dk-kpi-grid">
            <StatsCardSkeleton kpi />
            <StatsCardSkeleton kpi />
            <StatsCardSkeleton kpi />
          </div>
        </div>
      </SkeletonRegion>
    );
  }

  const name = `${student.firstName} ${student.lastName}`;
  const born = student.dateOfBirth ? ageYears(student.dateOfBirth) : null;
  const catalog = classes.data?.items ?? [];
  const available = enrollableClasses(catalog, student.classes.map((course) => course.id));
  const classesLoading = !classes.data && !classes.error;
  const events = profileEvents(student, {
    registered: text.activityRegistered,
    enrolled: text.activityEnrolled,
    pickup: text.activityPickup,
  }, separator);
  const notes = student.notes?.trim() ?? '';

  return (
    <div className="dk-student">
      <header className="dk-card dk-student-head">
        <nav className="dk-crumb" aria-label={text.pages['/app/students']}>
          <Link href="/app/students">{text.pages['/app/students']}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{name}</span>
        </nav>
        <div className="dk-student-head-row">
          <div className="dk-student-person">
            <span className="dk-student-avatar" aria-hidden="true">{initials(student.firstName, student.lastName)}</span>
            <div className="dk-student-title">
              <div className="dk-profile">
                <h1>{name}</h1>
                <StatusBadge status={student.status} label={recordLabel(student.status, locale)} />
              </div>
              <p className="dk-student-meta">
                <span>{text.studentReference} <bdi className="dk-student-id" dir="ltr">{student.id}</bdi></span>
                <span className="dk-student-dot" aria-hidden="true" />
                <span>{text.registered} {formatProfileDate(student.createdAt, locale)}</span>
              </p>
            </div>
          </div>
          {admin ? (
            <div className="dk-student-actions">
              <button className="dk-btn quiet-danger" type="button" onClick={() => { records.clearError(); setConfirmArchive(true); }}>
                <Icon name="archive" size={16} />
                {text.archive}
              </button>
              <button className="dk-btn" type="button" onClick={edit}>
                <Icon name="edit" size={16} />
                {text.edit}
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <div className="dk-kpi-grid">
        <StatCard label={text.age} value={born === null ? text.unavailable : born} icon="calendar" tone="default" />
        <StatCard label={text.activeClasses} value={activeEnrollmentCount(student.classes)} icon="classes" tone="positive" />
        {canSeeParents ? <StatCard label={text.linkedParents} value={student.parents.length} icon="parents" tone="info" /> : null}
      </div>

      <div className="dk-student-layout">
        <div className="dk-student-main">
          <section className="dk-card" aria-labelledby="student-info-title">
            <h2 id="student-info-title">{text.studentInfo}</h2>
            <dl className="dk-student-facts">
              <div><dt>{text.firstName}</dt><dd>{student.firstName}</dd></div>
              <div><dt>{text.lastName}</dt><dd>{student.lastName}</dd></div>
              <div><dt>{text.birth}</dt><dd>{student.dateOfBirth ? formatProfileDate(student.dateOfBirth, locale) : text.unavailable}</dd></div>
              <div><dt>{text.academicLevel}</dt><dd>{academicLevelText(student.academicLevel, locale) ?? text.unavailable}</dd></div>
              <div><dt>{text.age}</dt><dd>{born === null ? text.unavailable : `${born} ${text.years}`}</dd></div>
              <div><dt>{text.status}</dt><dd><StatusBadge status={student.status} label={recordLabel(student.status, locale)} /></dd></div>
              <div><dt>{text.registered}</dt><dd>{formatProfileDate(student.createdAt, locale)}</dd></div>
              <div className={notes ? 'dk-span' : undefined}>
                <dt>{text.notes}</dt>
                <dd className={notes ? 'dk-note-block' : undefined}>{notes || text.unavailable}</dd>
              </div>
            </dl>
          </section>

          <section className="dk-card" aria-labelledby="student-classes-title">
            <div className="dk-section-head">
              <h2 id="student-classes-title">
                {text.studentClasses}
                <b className="dk-count">{student.classes.length}</b>
              </h2>
              {admin ? (
                <button className="dk-btn" type="button" onClick={openEnroll}>
                  <Icon name="classes" size={16} />
                  {text.addClass}
                </button>
              ) : null}
            </div>
            {student.classes.length === 0 ? <EmptyState icon="classes">{text.noStudentClasses}</EmptyState> : (
              <div className="dk-enroll-list">
                {student.classes.map((course) => (
                  <ClassRow
                    key={course.enrollmentId}
                    course={course}
                    locale={locale}
                    separator={separator}
                    canRemove={admin === true}
                    onRemove={() => { records.clearError(); setDrop({ id: course.enrollmentId, name: course.name }); }}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="dk-student-side">
          {canSeeParents ? (
            <section className="dk-card" aria-labelledby="student-parents-title">
              <div className="dk-section-head">
                <h2 id="student-parents-title">
                  {text.studentParents}
                  <b className="dk-count">{student.parents.length}</b>
                </h2>
              </div>
              {student.parents.length === 0 ? <EmptyState icon="parents">{text.noStudentParents}</EmptyState> : (
                <div className="dk-guardian-list">
                  {student.parents.map((parent) => (
                    <article key={parent.linkId} className="dk-guardian">
                      <header className="dk-guardian-head">
                        <span className="dk-guardian-mark" aria-hidden="true">{nameInitials(parent.name)}</span>
                        <div className="dk-guardian-id">
                          <h3>{parent.name}</h3>
                          {parent.status ? <StatusBadge status={parent.status} label={recordLabel(parent.status, locale)} /> : <span className="dk-guardian-missing">{text.unavailable}</span>}
                        </div>
                      </header>
                      <ParentFacts parent={parent} locale={locale} />
                      <footer className="dk-guardian-foot">
                        <button className="dk-btn ghost" type="button" onClick={() => setFocusParent(parent)}>
                          <Icon name="view" size={16} />
                          {text.viewProfile}
                        </button>
                      </footer>
                    </article>
                  ))}
                </div>
              )}
            </section>
          ) : null}

          <section className="dk-card" aria-labelledby="student-activity-title">
            <div className="dk-section-head">
              <h2 id="student-activity-title">{text.studentActivity}</h2>
              <Link className="dk-section-link" href="/app/history">{text.seeAll}</Link>
            </div>
            {events.length === 0 ? <EmptyState icon="history">{text.noStudentActivity}</EmptyState> : (
              <ol className="dk-timeline">
                {events.map((event) => {
                  const clock = formatClock(event.at, locale);
                  return (
                    <li key={event.id}>
                      <div className="dk-timeline-copy">
                        <strong>{event.title}</strong>
                        {event.detail ? <p>{event.detail}</p> : null}
                        {event.status ? <StatusBadge status={event.status} label={statusLabel(event.status, locale)} /> : null}
                      </div>
                      <time dateTime={event.at}>
                        <span>{formatProfileDate(event.at, locale)}</span>
                        {clock ? <span dir="ltr">{clock}</span> : null}
                      </time>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>

      <FormDialog open={open} title={text.edit} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <TextInput label={text.firstName} required value={form.firstName} error={issueText(issues.firstName, text)} onChange={(firstName) => { setForm((current) => ({ ...current, firstName })); setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), false)); }} onBlur={(firstName) => setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), true))} />
          <TextInput label={text.lastName} required value={form.lastName} error={issueText(issues.lastName, text)} onChange={(lastName) => { setForm((current) => ({ ...current, lastName })); setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), false)); }} onBlur={(lastName) => setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), true))} />
          <TextInput label={text.birth} type="date" dir="ltr" value={form.dateOfBirth} error={issueText(issues.dateOfBirth, text)} onChange={(dateOfBirth) => { setForm((current) => ({ ...current, dateOfBirth })); setIssues((current) => paintIssue(current, 'dateOfBirth', birthIssue(dateOfBirth), false)); }} onBlur={(dateOfBirth) => setIssues((current) => paintIssue(current, 'dateOfBirth', birthIssue(dateOfBirth), true))} />
          <div>
            <span className="dk-multi-label" id={editLevelLabelId}>{text.academicLevel}</span>
            <AcademicLevelSelect labelId={editLevelLabelId} value={form.academicLevel} onChange={(academicLevel) => setForm((current) => ({ ...current, academicLevel }))} />
          </div>
          <SelectInput label={text.status} value={form.status} onChange={(status) => setForm({ ...form, status })}>
            <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
            <option value="INACTIVE">{recordLabel('INACTIVE', locale)}</option>
          </SelectInput>
          <div>
            <span className="dk-multi-label" id={editClassLabelId}>{text.assigned}</span>
            <ClassMultiSelect labelId={editClassLabelId} options={classes.data?.items ?? []} value={form.classIds} loading={!classes.data && !classes.error} onChange={(classIds) => setForm((current) => ({ ...current, classIds }))} />
          </div>
          <AreaInput label={text.notes} value={form.notes} error={issueText(issues.notes, text)} onChange={(notes) => { setForm((current) => ({ ...current, notes })); setIssues((current) => paintIssue(current, 'notes', notesIssue(notes), false)); }} onBlur={(notes) => setIssues((current) => paintIssue(current, 'notes', notesIssue(notes), true))} />
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>

      <FormDialog open={enrollOpen} title={text.addClass} onClose={() => setEnrollOpen(false)}>
        <form className="dk-form" noValidate onSubmit={addClasses}>
          {classesLoading ? <p className="dk-muted">{text.loadingClasses}</p> : null}
          {classes.error ? <p className="dk-error" role="alert">{classes.error}</p> : null}
          {classes.data && available.length === 0 ? <p className="dk-muted">{catalog.some((course) => course.status === 'ACTIVE') ? text.noClassesToAdd : text.noClasses}</p> : null}
          {available.length > 0 ? (
            <div>
              <span className="dk-multi-label" id={addClassLabelId}>{text.assigned}</span>
              <ClassMultiSelect labelId={addClassLabelId} options={available} value={picked} loading={classesLoading} disabled={records.pending} onChange={setPicked} />
            </div>
          ) : null}
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn" type="submit" disabled={records.pending || classesLoading || available.length === 0 || picked.length === 0} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>

      <DetailsDialog
        open={focusParent !== null}
        wide={false}
        title={focusParent?.name ?? text.viewProfile}
        accessory={focusParent?.status ? <StatusBadge status={focusParent.status} label={recordLabel(focusParent.status, locale)} /> : undefined}
        footer={admin && focusParent ? (
          <Link className="dk-btn ghost dk-parent-action" href={`/app/parents?q=${encodeURIComponent(focusParent.email)}`}>
            <Icon name="manage" size={16} />
            {text.manageLinks}
          </Link>
        ) : undefined}
        onClose={() => setFocusParent(null)}
      >
        {focusParent ? (
          <div className="dk-parent-profile">
            <ParentFacts parent={focusParent} locale={locale} showMissingStatus />
          </div>
        ) : null}
      </DetailsDialog>

      <ConfirmationDialog
        open={confirmArchive}
        title={text.archiveStudent}
        body={text.archiveStudentBody}
        confirmLabel={text.archive}
        cancelLabel={text.cancel}
        onClose={() => setConfirmArchive(false)}
        onConfirm={() => {
          void records.mutate(`/directory/students/${student.id}`, 'DELETE', undefined, text.studentArchived).then((ok) => {
            if (ok) router.replace('/app/students');
          });
        }}
      />
      <ConfirmationDialog
        open={drop !== null}
        title={text.unenrollTitle}
        body={drop ? text.unenrollClassBody.replaceAll('{name}', drop.name) : text.unenrollBody}
        confirmLabel={text.remove}
        cancelLabel={text.cancel}
        onClose={() => setDrop(null)}
        onConfirm={() => {
          if (!drop) return;
          void records.mutate(`/directory/enrollments/${drop.id}`, 'DELETE', undefined, text.enrollmentRemoved).then((ok) => {
            if (ok) setDrop(null);
          });
        }}
      />
    </div>
  );
}

function ParentFacts({ parent, locale, showMissingStatus = false }: { parent: StudentParent; locale: 'fr' | 'ar'; showMissingStatus?: boolean }) {
  const { text } = useDash();
  return (
    <dl className="dk-guardian-grid">
      <ParentFact icon="parents" label={text.relationship}>{recordLabel(parent.relationship, locale)}</ParentFact>
      <ParentFact icon="check" label={text.canRequest}>{parent.canRequestPickup ? text.yes : text.no}</ParentFact>
      <ParentFact icon="mail" label={text.email} wide>
        <a href={`mailto:${parent.email}`} dir="ltr">{parent.email}</a>
      </ParentFact>
      <ParentFact icon="phone" label={text.phone} wide>
        {parent.phone ? <a href={`tel:${parent.phone}`} dir="ltr">{parent.phone}</a> : text.unavailable}
      </ParentFact>
      {showMissingStatus && !parent.status ? <ParentFact icon="info" label={text.status} wide>{text.unavailable}</ParentFact> : null}
    </dl>
  );
}

function ParentFact({ icon, label, wide = false, children }: { icon: IconName; label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'dk-span' : undefined}>
      <span className="dk-guardian-icon" aria-hidden="true"><Icon name={icon} size={15} /></span>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function ClassRow({
  course,
  locale,
  separator,
  canRemove,
  onRemove,
}: {
  course: StudentClass;
  locale: 'fr' | 'ar';
  separator: string;
  canRemove: boolean;
  onRemove: () => void;
}) {
  const { text } = useDash();
  const slots = uniqueSchedules(course.schedules);
  return (
    <article className="dk-enroll">
      <div className="dk-enroll-top">
        <h3>{course.name}</h3>
        <StatusBadge status={course.status} label={recordLabel(course.status, locale)} />
        {canRemove ? <RowAction label={text.remove} icon="remove" danger onClick={onRemove} /> : null}
      </div>
      <dl className="dk-enroll-facts">
        <div><dt>{text.subject}</dt><dd>{course.subject?.trim() || text.unavailable}</dd></div>
        <div><dt>{text.teachers}</dt><dd>{course.teachers.join(separator) || text.unavailable}</dd></div>
        <div><dt>{text.registered}</dt><dd>{course.enrolledAt ? formatProfileDate(course.enrolledAt, locale) : text.unavailable}</dd></div>
      </dl>
      {slots.length === 0 ? <p className="dk-muted">{text.noSchedules}</p> : (
        <div className="dk-sessions">
          <table className="dk-sessions-table">
            <caption>{text.sessions}</caption>
            <thead>
              <tr>
                <th scope="col">{text.day}</th>
                <th scope="col">{text.schedulePeriod}</th>
                <th scope="col">{text.time}</th>
                <th scope="col">{text.classRoom}</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => {
                const period = scheduleWindow(slot.effectiveFrom, slot.effectiveUntil, locale);
                return (
                  <tr key={slot.id}>
                    <td><span className="dk-session-key">{text.day}</span>{weekdayLabel(slot.weekday, locale)}</td>
                    <td><span className="dk-session-key">{text.schedulePeriod}</span>{period ?? text.unavailable}</td>
                    <td><span className="dk-session-key">{text.time}</span><bdi className="dk-session-clock" dir="ltr">{slot.startTime}–{slot.endTime}</bdi></td>
                    <td><span className="dk-session-key">{text.classRoom}</span>{slot.roomName ?? text.unavailable}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

function useCanSeeParents(): boolean | null {
  const [value, setValue] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('wasli.user');
      const roles = raw ? ((JSON.parse(raw) as { roles?: string[] }).roles ?? []) : [];
      setValue(roles.includes('CENTER_ADMIN') || roles.includes('RECEPTION'));
    } catch {
      setValue(false);
    }
  }, []);
  return value;
}
