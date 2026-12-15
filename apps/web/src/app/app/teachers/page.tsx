'use client';

import { useId, useState } from 'react';
import { emailIssue, focusInvalid, hasIssues, issueText, nameIssue, paintIssue, personIssues, phoneIssue, selectIssue, type Issue } from '@/components/app/form-rules';
import { Icon } from '@/components/app/icons';
import { recordLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { staffMembers, staffStatusLabel, teacherCensus, visibleStaff, type StaffKind, type StaffMember } from '@/components/app/staff-directory';
import { DirectorySkeleton, StatsCardSkeleton } from '@/components/app/skeleton';
import { OverflowPills } from '@/components/app/overflow-pills';
import { ConfirmationDialog, DataTable, DetailsDialog, ErrorState, FormDialog, PageHeader, PersonMark, RowAction, SearchBar, SelectInput, StatCard, StatusBadge, TextInput } from '@/components/app/ui';

type Teacher = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: string;
  classes: { assignmentId: string; classId: string; name: string }[];
};
type ReceptionAccount = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: string;
};
type Course = { id: string; name: string; subject: string | null; status: string };

function assignmentLabel(course: { classId: string; name: string }, subjectOf: (classId: string) => string | null | undefined): string {
  const subject = subjectOf(course.classId)?.trim();
  if (!subject || subject.localeCompare(course.name, undefined, { sensitivity: 'accent' }) === 0) return course.name;
  return `${course.name} · ${subject}`;
}

const blank = { firstName: '', lastName: '', email: '', phone: '', status: 'ACTIVE' };

function memberInitials(firstName: string, lastName: string): string {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toLocaleUpperCase();
}

function classSubject(name: string, subject: string | null | undefined): string | undefined {
  const trimmed = subject?.trim();
  if (!trimmed || trimmed.localeCompare(name, undefined, { sensitivity: 'accent' }) === 0) return undefined;
  return trimmed;
}

export default function TeachersPage() {
  const { locale, text } = useDash();
  const admin = useAdmin();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(blank);
  const [kind, setKind] = useState<StaffKind | ''>('');
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<StaffMember | null>(null);
  const [assignFor, setAssignFor] = useState<Teacher | null>(null);
  const [classId, setClassId] = useState('');
  const [unassign, setUnassign] = useState<{ id: string; name: string } | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [issues, setIssues] = useState<Partial<Record<'firstName' | 'lastName' | 'email' | 'phone', Issue>>>({});
  const [roleIssue, setRoleIssue] = useState<Issue | undefined>();
  const [assignIssue, setAssignIssue] = useState<Issue | undefined>();
  const classLegendId = useId();
  const records = useRecords<{ items: Teacher[] }>(`/directory/teachers${submitted ? `?q=${encodeURIComponent(submitted)}` : ''}`);
  const directory = useRecords<{ items: Teacher[] }>('/directory/teachers');
  const reception = useRecords<{ items: ReceptionAccount[] }>('/directory/reception');
  const classes = useRecords<{ items: Course[] }>('/directory/classes');
  const statusLabels = { active: recordLabel('ACTIVE', locale), inactive: recordLabel('INACTIVE', locale), invited: text.staffInvitePending };

  function openCreate(): void {
    setIssues({});
    setRoleIssue(undefined);
    records.clearError();
    reception.clearError();
    setEditing(null);
    setKind('');
    setForm(blank);
    setOpen(true);
  }

  function openTeacher(teacher: Teacher): void {
    setIssues({});
    setRoleIssue(undefined);
    records.clearError();
    setEditing(teacher);
    setKind('TEACHER');
    setForm({ firstName: teacher.firstName, lastName: teacher.lastName, email: teacher.email, phone: teacher.phone ?? '', status: teacher.status });
    setOpen(true);
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    records.clearError();
    reception.clearError();
    const trimmed = { ...form, firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), phone: form.phone.trim() };
    setForm(trimmed);
    const missingRole = editing ? undefined : selectIssue(kind);
    setRoleIssue(missingRole);
    const next = personIssues({ ...trimmed, emailRequired: !editing });
    setIssues(next);
    if (missingRole || hasIssues(next)) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const profile = { firstName: trimmed.firstName, lastName: trimmed.lastName, phone: trimmed.phone || null };
    if (editing) {
      const body = { ...profile, ...(trimmed.status === 'INVITED' ? {} : { status: trimmed.status }) };
      const ok = await records.mutate(`/directory/teachers/${editing.id}`, 'PATCH', body, text.teacherUpdated);
      if (ok) {
        directory.reload();
        setOpen(false);
      }
      return;
    }
    const body = { ...profile, email: trimmed.email };
    const ok = kind === 'RECEPTION'
      ? await reception.mutate('/directory/reception', 'POST', body, text.receptionAdded)
      : await records.mutate('/directory/teachers', 'POST', body, text.teacherAdded);
    if (ok) {
      if (kind === 'TEACHER') directory.reload();
      setOpen(false);
    }
  }

  const members = staffMembers(records.data?.items ?? [], reception.data?.items ?? []);
  const visible = visibleStaff(members, { query: submitted, status, kind: role });
  const focus = records.data?.items.find((teacher) => teacher.id === focusId) ?? null;
  const subjectOf = (classId: string) => classes.data?.items.find((course) => course.id === classId)?.subject;
  const availableClasses = classes.data?.items.filter((course) => course.status === 'ACTIVE' && !assignFor?.classes.some((assigned) => assigned.classId === course.id)) ?? [];
  const formError = kind === 'RECEPTION' ? reception.formError : records.formError;
  const pending = kind === 'RECEPTION' ? reception.pending : records.pending;

  if ((records.error && !records.data) || (reception.error && !reception.data)) {
    return <ErrorState message={records.error || reception.error || text.actionFailed} retry={text.retry} onRetry={() => { records.reload(); reception.reload(); }} />;
  }
  if (!records.data || !reception.data || admin === null) {
    return (
      <>
        <PageHeader title={text.pages['/app/teachers']} lede={text.teachersLede} />
        <div className="dk-kpi-grid">
          {Array.from({ length: 4 }, (_, index) => <StatsCardSkeleton key={index} kpi />)}
        </div>
        <DirectorySkeleton label={text.loading} columns={6} filters={3} />
      </>
    );
  }
  if (!admin) return <ErrorState message={text.actionFailed} retry={text.retry} onRetry={() => undefined} />;

  const teacherStats = directory.data ? teacherCensus(directory.data.items) : null;
  const roleLabel = role === 'TEACHER' ? text.roleTeacher : role === 'RECEPTION' ? text.roleReception : '';
  const filters = [
    submitted ? { key: 'q', label: submitted, clear: () => { setQuery(''); setSubmitted(''); } } : null,
    roleLabel ? { key: 'role', label: roleLabel, clear: () => setRole('') } : null,
    status ? { key: 'status', label: staffStatusLabel(status, statusLabels), clear: () => setStatus('') } : null,
  ].filter((filter): filter is { key: string; label: string; clear: () => void } => filter !== null);

  return (
    <div className="dk-staff dk-roster-page">
      <PageHeader title={text.pages['/app/teachers']} lede={text.teachersLede}>
        <button className="dk-btn" type="button" onClick={openCreate}>+ {text.addMember}</button>
      </PageHeader>
      <section className="dk-kpi-grid" aria-label={text.teachers}>
        <StatCard icon="teachers" tone="default" label={text.teachers} value={teacherStats ? teacherStats.total : text.unavailable} hint={text.teacherTotalHint} />
        <StatCard icon="check" tone="positive" label={text.statActive} value={teacherStats ? teacherStats.active : text.unavailable} hint={text.teacherActiveHint} />
        <StatCard icon="deactivate" tone="secondary" label={text.statInactive} value={teacherStats ? teacherStats.inactive : text.unavailable} hint={text.teacherInactiveHint} />
        <StatCard icon="classes" tone="info" label={text.teacherAssigned} value={teacherStats ? teacherStats.assigned : text.unavailable} hint={text.teacherAssignedHint} />
      </section>
      <section className="dk-roster">
        <div className="dk-roster-bar">
          <SearchBar label={text.search} placeholder={text.search} value={query} onChange={setQuery} onSubmit={() => setSubmitted(query.trim())} />
          <div className="dk-roster-filters dk-roster-filters-2">
            <select className="dk-roster-select" aria-label={text.roleColumn} title={roleLabel || text.allRoles} value={role} onChange={(event) => setRole(event.target.value)}>
              <option value="">{text.allRoles}</option>
              <option value="TEACHER">{text.roleTeacher}</option>
              <option value="RECEPTION">{text.roleReception}</option>
            </select>
            <select className="dk-roster-select" aria-label={text.status} title={status ? staffStatusLabel(status, statusLabels) : text.allStatuses} value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{text.allStatuses}</option>
              <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
              <option value="INVITED">{text.staffInvitePending}</option>
              <option value="INACTIVE">{recordLabel('INACTIVE', locale)}</option>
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
            <button className="dk-filter-clear" type="button" onClick={() => { setQuery(''); setSubmitted(''); setRole(''); setStatus(''); }}>{text.clearFilters}</button>
          </div>
        ) : null}
      <DataTable
        columns={[text.name, text.contact, text.roleColumn, text.status, text.assignments, text.actions]}
        empty={submitted || status || role ? text.noStaffMatch : text.noStaff}
        rows={visible.map((member) => {
          const teacher = member.kind === 'TEACHER' ? records.data?.items.find((item) => item.id === member.id) : undefined;
          return {
            id: member.key,
            cells: [
              <PersonMark key={`${member.key}-name`} name={`${member.firstName} ${member.lastName}`} seed={member.id} />,
              <span className="dk-stack-text" key={`${member.key}-contact`}><span className="dk-contact" dir="ltr">{member.email}</span>{member.phone ? <span className="dk-contact" dir="ltr">{member.phone}</span> : null}</span>,
              <span className={member.kind === 'TEACHER' ? 'dk-role teacher' : 'dk-role reception'} key={`${member.key}-role`}>{member.kind === 'TEACHER' ? text.roleTeacher : text.roleReception}</span>,
              <StatusBadge key={`${member.key}-status`} status={member.status} label={staffStatusLabel(member.status, statusLabels)} />,
              member.kind === 'RECEPTION'
                ? <span className="dk-class-pill" key={`${member.key}-work`}>{text.receptionDuty}</span>
                : <OverflowPills key={`${member.key}-work`} items={member.classes.map((course) => ({ id: course.assignmentId, name: assignmentLabel(course, subjectOf) }))} empty={text.noAssigned} extraTemplate={text.moreClassesLabel} extraOne={text.moreClassesOne} listLabel={text.assignments} />,
              <span className="dk-row-actions" key={`${member.key}-actions`}>
                {teacher ? <RowAction label={text.edit} icon="edit" onClick={() => openTeacher(teacher)} /> : <RowAction label={text.details} icon="view" onClick={() => setDetail(member)} />}
                {teacher && teacher.status !== 'INACTIVE' ? <RowAction label={text.assignClass} icon="assign" onClick={() => { setAssignIssue(undefined); records.clearError(); setClassId(''); setAssignFor(teacher); }} /> : null}
                {teacher ? <RowAction label={text.manageClasses} icon="manage" onClick={() => setFocusId(teacher.id)} /> : null}
              </span>,
            ],
          };
        })}
      />
      </section>
      <DetailsDialog
        open={focus !== null}
        panelClass="dk-assign-sheet"
        wide={false}
        title={focus ? `${focus.firstName} ${focus.lastName}` : text.manageClasses}
        mark={focus ? memberInitials(focus.firstName, focus.lastName) : undefined}
        meta={focus ? (
          <span className="dk-assign-badges">
            <span className="dk-role teacher">{text.roleTeacher}</span>
            <StatusBadge status={focus.status} label={staffStatusLabel(focus.status, statusLabels)} />
          </span>
        ) : undefined}
        onClose={() => setFocusId(null)}
      >
        {focus ? (
          <>
            <p className="dk-assign-note">
              <span className="dk-assign-note-icon" aria-hidden="true"><Icon name="info" size={15} /></span>
              <span>{text.roleTeacherHelp}</span>
            </p>
            <section className="dk-assign-section" aria-labelledby="staff-assignments">
              <h3 id="staff-assignments">{text.assignments}</h3>
              {focus.classes.length === 0 ? <p className="dk-class-empty">{text.noAssigned}</p> : (
                <ul className="dk-assign-cards">
                  {focus.classes.map((course) => {
                    const subject = classSubject(course.name, subjectOf(course.classId));
                    return (
                      <li key={course.assignmentId}>
                        <span className="dk-class-mark" aria-hidden="true"><Icon name="classes" size={16} /></span>
                        <span className="dk-class-copy">
                          <strong>{course.name}</strong>
                          {subject ? <small>{subject}</small> : null}
                        </span>
                        <button className="dk-btn quiet-danger" type="button" onClick={() => setUnassign({ id: course.assignmentId, name: course.name })}>
                          <Icon name="remove" size={14} />
                          {text.unassign}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </DetailsDialog>
      <DetailsDialog open={detail !== null} title={detail ? `${detail.firstName} ${detail.lastName}` : text.details} onClose={() => setDetail(null)}>
        {detail ? (
          <>
            <dl className="dk-staff-facts">
              <div><dt>{text.email}</dt><dd dir="ltr">{detail.email}</dd></div>
              <div><dt>{text.phone}</dt><dd dir="ltr">{detail.phone || text.unavailable}</dd></div>
              <div><dt>{text.roleColumn}</dt><dd>{text.roleReception}</dd></div>
              <div><dt>{text.status}</dt><dd><StatusBadge status={detail.status} label={staffStatusLabel(detail.status, statusLabels)} /></dd></div>
              <div><dt>{text.assignments}</dt><dd>{text.receptionDuty}</dd></div>
            </dl>
            <p className="dk-note">{detail.status === 'INVITED' ? text.receptionInviteLocked : text.roleReceptionHelp}</p>
          </>
        ) : null}
      </DetailsDialog>
      <FormDialog open={open} panelClass="dk-member-dialog" lede={editing ? undefined : text.addMemberLede} title={editing ? text.edit : text.addMember} onClose={() => setOpen(false)}>
        <form className="dk-form dk-staff-form" noValidate onSubmit={save}>
          {editing ? null : (
            <fieldset className={roleIssue ? 'dk-role-pick invalid' : 'dk-role-pick'}>
              <legend>{text.memberRole}</legend>
              {(['TEACHER', 'RECEPTION'] as const).map((value) => (
                <label className={kind === value ? 'dk-role-option is-selected' : 'dk-role-option'} key={value}>
                  <input
                    type="radio"
                    name="memberKind"
                    value={value}
                    checked={kind === value}
                    aria-invalid={roleIssue ? true : undefined}
                    onChange={() => { setKind(value); setRoleIssue(undefined); records.clearError(); reception.clearError(); }}
                  />
                  <span className="dk-role-mark" aria-hidden="true"><Icon name={value === 'TEACHER' ? 'teachers' : 'reception'} size={16} /></span>
                  <span className="dk-role-copy">
                    <strong>{value === 'TEACHER' ? text.roleTeacher : text.roleReception}</strong>
                    <small>{value === 'TEACHER' ? text.roleTeacherCard : text.roleReceptionCard}</small>
                  </span>
                </label>
              ))}
              {roleIssue ? <p className="dk-error" role="alert">{issueText(roleIssue, text)}</p> : null}
            </fieldset>
          )}
          <div className="dk-member-grid">
            <TextInput label={text.firstName} required value={form.firstName} error={issueText(issues.firstName, text)} onChange={(firstName) => { setForm((current) => ({ ...current, firstName })); setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), false)); }} onBlur={(firstName) => setIssues((current) => paintIssue(current, 'firstName', nameIssue(firstName), true))} />
            <TextInput label={text.lastName} required value={form.lastName} error={issueText(issues.lastName, text)} onChange={(lastName) => { setForm((current) => ({ ...current, lastName })); setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), false)); }} onBlur={(lastName) => setIssues((current) => paintIssue(current, 'lastName', nameIssue(lastName), true))} />
            <TextInput label={text.email} type="email" required dir="ltr" disabled={Boolean(editing)} value={form.email} error={issueText(issues.email, text)} onChange={(email) => { setForm((current) => ({ ...current, email })); setIssues((current) => paintIssue(current, 'email', emailIssue(email, !editing), false)); }} onBlur={(email) => setIssues((current) => paintIssue(current, 'email', emailIssue(email, !editing), true))} />
            <TextInput label={text.phone} type="tel" dir="ltr" value={form.phone} error={issueText(issues.phone, text)} onChange={(phone) => { setForm((current) => ({ ...current, phone })); setIssues((current) => paintIssue(current, 'phone', phoneIssue(phone), false)); }} onBlur={(phone) => setIssues((current) => paintIssue(current, 'phone', phoneIssue(phone), true))} />
          </div>
          {editing ? <p className="dk-member-hint">{editing.status === 'INVITED' ? text.inviteEditLocked : text.emailLockedHint}</p> : null}
          {editing && form.status !== 'INVITED' ? (
            <SelectInput label={text.status} value={form.status} onChange={(next) => setForm({ ...form, status: next })}>
              <option value="ACTIVE">{recordLabel('ACTIVE', locale)}</option>
              <option value="INACTIVE">{recordLabel('INACTIVE', locale)}</option>
            </SelectInput>
          ) : null}
          {kind === 'TEACHER' && !editing ? <p className="dk-member-assign">{text.teacherAssignLater}</p> : null}
          {editing ? null : (
            <p className="dk-invite-note">
              <span className="dk-invite-icon" aria-hidden="true"><Icon name="info" size={15} /></span>
              <span>{text.invitationExplain}</span>
            </p>
          )}
          {formError ? <p className="dk-error" role="alert">{formError}</p> : null}
          <button className="dk-btn ghost" type="button" onClick={() => setOpen(false)}>{text.cancel}</button>
          <button className="dk-btn" type="submit" disabled={pending} aria-busy={pending}>{pending ? text.loading : editing ? text.confirm : text.sendInvitation}</button>
        </form>
      </FormDialog>
      <FormDialog
        open={assignFor !== null}
        panelClass="dk-assign-dialog"
        title={text.assignClass}
        lede={assignFor ? text.assignClassLede.replace('{name}', `${assignFor.firstName} ${assignFor.lastName}`) : undefined}
        mark={<Icon name="assign" size={18} />}
        onClose={() => setAssignFor(null)}
      >
        <form className="dk-form dk-staff-form" noValidate onSubmit={(event) => {
          event.preventDefault();
          const formNode = event.currentTarget;
          if (!assignFor) return;
          records.clearError();
          const issue = selectIssue(classId);
          setAssignIssue(issue);
          if (issue) {
            requestAnimationFrame(() => focusInvalid(formNode));
            return;
          }
          void records.mutate('/directory/teacher-classes', 'POST', { teacherUserId: assignFor.id, classId }, text.assignmentAdded).then((ok) => { if (ok) { directory.reload(); setAssignFor(null); } });
        }}>
          <fieldset className={assignIssue ? 'dk-class-pick invalid' : 'dk-class-pick'} tabIndex={availableClasses.length === 0 ? -1 : undefined} aria-invalid={assignIssue && availableClasses.length === 0 ? true : undefined}>
            <legend id={classLegendId}>{text.className}</legend>
            <p className="dk-class-help">{text.assignClassHelp}</p>
            {!classes.data && !classes.error ? <p className="dk-class-help">{text.loadingClasses}</p> : null}
            {classes.error && !classes.data ? <p className="dk-error" role="alert">{classes.error}</p> : null}
            {classes.data && availableClasses.length === 0 ? <p className="dk-class-empty">{text.assignClassEmpty}</p> : null}
            {availableClasses.length > 0 ? (
              <div className="dk-class-options" role="radiogroup" aria-labelledby={classLegendId}>
                {availableClasses.map((course) => {
                  const subject = classSubject(course.name, course.subject);
                  const selected = classId === course.id;
                  return (
                    <label className={selected ? 'dk-class-option is-selected' : 'dk-class-option'} key={course.id}>
                      <input
                        type="radio"
                        name="assignClass"
                        value={course.id}
                        checked={selected}
                        aria-invalid={assignIssue ? true : undefined}
                        onChange={() => { setClassId(course.id); setAssignIssue(undefined); records.clearError(); }}
                      />
                      <span className="dk-class-mark" aria-hidden="true"><Icon name="classes" size={16} /></span>
                      <span className="dk-class-copy">
                        <strong>{course.name}</strong>
                        {subject ? <small>{subject}</small> : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : null}
            {assignIssue ? <p className="dk-error" role="alert">{issueText(assignIssue, text)}</p> : null}
          </fieldset>
          {records.formError ? <p className="dk-error" role="alert">{records.formError}</p> : null}
          <button className="dk-btn ghost" type="button" onClick={() => setAssignFor(null)}>{text.cancel}</button>
          <button className="dk-btn" type="submit" disabled={records.pending || availableClasses.length === 0} aria-busy={records.pending}>{records.pending ? text.loading : text.assignClass}</button>
        </form>
      </FormDialog>
      <ConfirmationDialog
        open={unassign !== null}
        title={unassign ? `${text.unassign} ${unassign.name}` : text.unassignTitle}
        body={text.unassignBody}
        confirmLabel={text.unassign}
        cancelLabel={text.cancel}
        onClose={() => setUnassign(null)}
        onConfirm={() => {
          if (unassign) void records.mutate(`/directory/teacher-classes/${unassign.id}`, 'DELETE', undefined, text.assignmentRemoved).then((ok) => { if (ok) { directory.reload(); setUnassign(null); } });
        }}
      />
    </div>
  );
}
