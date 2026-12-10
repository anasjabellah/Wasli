'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { focusInvalid, hasIssues, issueText, paintIssue, scheduleIssues, type Issue } from '@/components/app/form-rules';
import { Icon } from '@/components/app/icons';
import { weekdayLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { useAdmin, useRecords } from '@/components/app/records';
import { addDays, dayHeading, dayNumber, displayName, entryTone, localISODate, mondayOf, occursOn, teacherLabel, timetableStats, weekDates, weekdayOf, weekdayShort, weekLabel, type Weekday } from '@/components/app/schedule-board';
import { ScheduleSkeleton } from '@/components/app/skeleton';
import { ConfirmationDialog, ErrorState, FormDialog, RowAction, SelectInput, StatCard, TextInput } from '@/components/app/ui';

type Schedule = {
  id: string;
  classId: string;
  className: string;
  subject: string | null;
  weekday: string;
  startTime: string;
  endTime: string;
  effectiveFrom: string;
  effectiveUntil: string | null;
  teachers: string[];
  roomId: string | null;
  roomName: string | null;
};
type Course = { id: string; name: string; status: string; teachers: { name: string }[] };
type Room = { id: string; name: string; isActive: boolean };
type IssueKey = 'classId' | 'roomId' | 'startTime' | 'endTime' | 'effectiveFrom' | 'effectiveUntil';
type View = 'week' | 'list';
const blank = { classId: '', roomId: '', weekday: 'MONDAY', startTime: '16:00', endTime: '17:30', effectiveFrom: '', effectiveUntil: '' };

export default function SchedulesPage() {
  const { locale, text } = useDash();
  const admin = useAdmin();
  const records = useRecords<{ items: Schedule[] }>('/directory/schedules');
  const classes = useRecords<{ items: Course[] }>('/directory/classes?status=ACTIVE');
  const rooms = useRecords<{ items: Room[] }>(admin ? '/directory/rooms' : '');
  const today = localISODate(new Date());
  const [monday, setMonday] = useState(() => mondayOf(today));
  const [focus, setFocus] = useState<Weekday>(() => weekdayOf(today));
  const [view, setView] = useState<View>('week');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState(blank);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [issues, setIssues] = useState<Partial<Record<IssueKey, Issue>>>({});
  const formRef = useRef(form);
  formRef.current = form;
  const days = weekDates(monday);
  const currentWeek = monday === mondayOf(today);
  const separator = locale === 'ar' ? '، ' : ', ';

  function edit(row?: Schedule, day?: { weekday: string; date: string }): void {
    setIssues({});
    records.clearError();
    setEditing(row?.id ?? null);
    if (day) setFocus(day.weekday as Weekday);
    const focusDate = day?.date ?? days.find((item) => item.weekday === focus)?.date ?? today;
    const nextForm = row
      ? { classId: row.classId, roomId: row.roomId ?? '', weekday: row.weekday, startTime: row.startTime, endTime: row.endTime, effectiveFrom: row.effectiveFrom, effectiveUntil: row.effectiveUntil ?? '' }
      : { ...blank, weekday: day?.weekday ?? focus, effectiveFrom: focusDate };
    formRef.current = nextForm;
    setForm(nextForm);
    setOpen(true);
  }

  function paint(key: IssueKey, patch: Partial<typeof form>, show: boolean): void {
    const nextForm = { ...formRef.current, ...patch };
    formRef.current = nextForm;
    setForm(nextForm);
    setIssues((currentIssues) => {
      let next = currentIssues;
      for (const field of Object.keys(patch) as IssueKey[]) {
        next = paintIssue(next, field, scheduleIssues(nextForm)[field], show || Boolean(next[field]));
      }
      if (key === 'startTime' || key === 'effectiveFrom') {
        const partner: IssueKey = key === 'startTime' ? 'endTime' : 'effectiveUntil';
        next = paintIssue(next, partner, scheduleIssues(nextForm)[partner], Boolean(next[partner]));
      }
      return next;
    });
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const formNode = event.currentTarget;
    records.clearError();
    const next = scheduleIssues(form);
    setIssues(next);
    if (hasIssues(next)) {
      requestAnimationFrame(() => focusInvalid(formNode));
      return;
    }
    const ok = await records.mutate(editing ? `/directory/schedules/${editing}` : '/directory/schedules', editing ? 'PATCH' : 'POST', {
      classId: form.classId,
      roomId: form.roomId,
      weekday: form.weekday,
      startTime: form.startTime,
      endTime: form.endTime,
      effectiveFrom: form.effectiveFrom,
      effectiveUntil: form.effectiveUntil || null,
    }, editing ? text.scheduleUpdated : text.scheduleAdded);
    if (ok) setOpen(false);
  }

  if (records.error && !records.data) return <ErrorState message={records.error} retry={text.retry} onRetry={records.reload} />;
  if (!records.data) return <ScheduleSkeleton label={text.loading} />;

  const items = records.data.items;
  const stats = timetableStats(items);
  const selected = days.find((day) => day.weekday === focus) ?? days[0];
  const selectedRows = slotsOn(items, selected.weekday, selected.date);
  const visible = days.flatMap((day) => slotsOn(items, day.weekday, day.date));
  const activeRooms = rooms.data?.items.filter((room) => room.isActive || room.id === form.roomId) ?? [];
  const selectedTeachers = classes.data?.items.find((course) => course.id === form.classId)?.teachers.map((teacher) => teacher.name) ?? [];
  const columns = {
    index: '#',
    time: text.timeColumn,
    subject: text.subject,
    teacher: text.teacherColumn,
    className: text.className,
    room: text.roomColumn,
    actions: text.actions,
    day: text.day,
  };

  return (
    <div className={view === 'list' ? 'dk-tt is-list' : 'dk-tt'}>
      <header className="dk-page-head dk-tt-head">
        <div className="dk-tt-title">
          <span className="dk-tt-mark"><Icon name="calendar" size={20} /></span>
          <div>
            <h1>{text.pages['/app/schedules']}</h1>
            <p>{text.scheduleNote}</p>
          </div>
        </div>
        {admin ? <button className="dk-btn" type="button" onClick={() => edit()}>{text.newSchedule}</button> : null}
      </header>
      <div className="dk-stats dk-tt-stats">
        <StatCard icon="schedules" accent="blue" label={text.scheduleCount} value={stats.slots} />
        <StatCard icon="classes" accent="lime" label={text.kpiSubjects} value={stats.subjects} />
        <StatCard icon="teachers" accent="navy" label={text.teachers} value={stats.teachers} />
        <StatCard icon="rooms" accent="violet" label={text.pages['/app/rooms']} value={stats.rooms} />
      </div>
      <div className="dk-tt-bar">
        <div className="dk-tt-moves">
          <button className="dk-tt-shift" type="button" aria-label={text.previousWeek} onClick={() => setMonday(addDays(monday, -7))}>
            <Icon name="chevron" size={16} />
          </button>
          <p className="dk-tt-range">{weekLabel(monday, locale)}</p>
          <button className="dk-tt-shift next" type="button" aria-label={text.nextWeek} onClick={() => setMonday(addDays(monday, 7))}>
            <Icon name="chevron" size={16} />
          </button>
        </div>
        <div className="dk-tt-tools">
          <button className="dk-btn ghost" type="button" disabled={currentWeek} onClick={() => { setMonday(mondayOf(today)); setFocus(weekdayOf(today)); }}>{text.thisWeek}</button>
          <div className="dk-tt-views" role="group" aria-label={text.pages['/app/schedules']}>
            <button className="dk-btn ghost" type="button" aria-pressed={view === 'week'} onClick={() => setView('week')}>{text.viewWeek}</button>
            <button className="dk-btn ghost" type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>{text.viewList}</button>
          </div>
        </div>
      </div>
      {items.length > 0 && visible.length === 0 ? <p className="dk-tt-note">{text.scheduleWeekEmpty}</p> : null}
      <div className="dk-tt-board">
        {view === 'list' ? (
          <section className="dk-tt-day">
            <header className="dk-tt-dayhead">
              <h2>{text.viewList} <span>{weekLabel(monday, locale)}</span> <span className="dk-tt-count">{visible.length}</span></h2>
            </header>
            {visible.length === 0 ? <p className="dk-tt-empty">{text.noSchedules}</p> : (
              <SlotTable
                rows={visible.map((row) => ({ ...row, dayLabel: `${weekdayLabel(row.weekday, locale)} ${dayHeading(row.occursOn, locale)}` }))}
                columns={columns}
                admin={admin === true}
                missingTeacher={text.noTeacherOnSlot}
                missingRoom={text.noRoomOnSlot}
                missingSubject={text.unavailable}
                separator={separator}
                editLabel={text.edit}
                removeLabel={text.remove}
                showDay
                onEdit={edit}
                onRemove={setRemoveId}
              />
            )}
          </section>
        ) : (
          <DayTimetable
            day={selected}
            days={days}
            today={today}
            locale={locale}
            rows={selectedRows}
            admin={admin === true}
            labels={{
              day: text.day,
              today: text.today,
              add: text.addSlot,
              empty: text.noDay,
              missingTeacher: text.noTeacherOnSlot,
              missingRoom: text.noRoomOnSlot,
              missingSubject: text.unavailable,
              edit: text.edit,
              remove: text.remove,
            }}
            columns={columns}
            separator={separator}
            weekdayName={(weekday) => weekdayLabel(weekday, locale)}
            onSelect={setFocus}
            onAdd={(day) => edit(undefined, day)}
            onEdit={edit}
            onRemove={setRemoveId}
          />
        )}
      </div>
      <FormDialog open={open} wide title={editing ? text.edit : text.newSchedule} onClose={() => setOpen(false)}>
        <form className="dk-form" noValidate onSubmit={save}>
          <div className="dk-schedule-fields">
            <div className="dk-span">
              <SelectInput label={text.className} required value={form.classId} error={issueText(issues.classId, text)} onChange={(classId) => paint('classId', { classId }, false)} onBlur={(classId) => paint('classId', { classId }, true)}>
                <option value="">{text.unavailable}</option>
                {classes.data?.items.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
              </SelectInput>
            </div>
            <div className="dk-span">
              {activeRooms.length === 0 ? (
                <>
                  <p className="dk-muted">{text.noRoomsForSchedule} <Link href="/app/rooms">{text.manageRooms}</Link></p>
                  {issues.roomId ? <span className="dk-field-error" role="alert">{issueText(issues.roomId, text)}</span> : null}
                </>
              ) : (
                <SelectInput label={text.pages['/app/rooms']} required value={form.roomId} error={issueText(issues.roomId, text)} onChange={(roomId) => paint('roomId', { roomId }, false)} onBlur={(roomId) => paint('roomId', { roomId }, true)}>
                  <option value="">{text.unavailable}</option>
                  {activeRooms.map((room) => (
                    <option key={room.id} value={room.id}>{room.name}{room.isActive ? '' : ` (${text.roomInactive})`}</option>
                  ))}
                </SelectInput>
              )}
            </div>
            <div className="dk-span">
              <SelectInput label={text.day} value={form.weekday} onChange={(weekday) => setForm((current) => ({ ...current, weekday }))}>
                {days.map((day) => <option key={day.weekday} value={day.weekday}>{weekdayLabel(day.weekday, locale)}</option>)}
              </SelectInput>
            </div>
            <TextInput label={text.start} type="time" required dir="ltr" value={form.startTime} error={issueText(issues.startTime, text)} onChange={(startTime) => paint('startTime', { startTime }, false)} onBlur={(startTime) => paint('startTime', { startTime }, true)} />
            <TextInput label={text.end} type="time" required dir="ltr" value={form.endTime} error={issueText(issues.endTime, text)} onChange={(endTime) => paint('endTime', { endTime }, false)} onBlur={(endTime) => paint('endTime', { endTime }, true)} />
            <TextInput label={text.effectiveFrom} type="date" required dir="ltr" value={form.effectiveFrom} error={issueText(issues.effectiveFrom, text)} onChange={(effectiveFrom) => paint('effectiveFrom', { effectiveFrom }, false)} onBlur={(effectiveFrom) => paint('effectiveFrom', { effectiveFrom }, true)} />
            <TextInput label={text.effectiveUntil} type="date" dir="ltr" value={form.effectiveUntil} error={issueText(issues.effectiveUntil, text)} onChange={(effectiveUntil) => paint('effectiveUntil', { effectiveUntil }, false)} onBlur={(effectiveUntil) => paint('effectiveUntil', { effectiveUntil }, true)} />
            {form.classId ? <p className="dk-span dk-muted">{text.teachers}: {teacherLabel(selectedTeachers, text.noTeacherOnSlot, separator)}</p> : null}
            {records.formError ? <p className="dk-span dk-error" role="alert">{records.formError}</p> : null}
          </div>
          <button className="dk-btn ghost" type="button" onClick={() => setOpen(false)}>{text.cancel}</button>
          <button className="dk-btn" type="submit" disabled={records.pending} aria-busy={records.pending}>{records.pending ? text.loading : text.confirm}</button>
        </form>
      </FormDialog>
      <ConfirmationDialog
        open={removeId !== null}
        title={text.deleteSchedule}
        body={text.deleteScheduleBody}
        confirmLabel={text.remove}
        cancelLabel={text.cancel}
        onClose={() => setRemoveId(null)}
        onConfirm={() => {
          if (removeId) void records.mutate(`/directory/schedules/${removeId}`, 'DELETE', undefined, text.scheduleRemoved).then((ok) => { if (ok) setRemoveId(null); });
        }}
      />
    </div>
  );
}

function DayTimetable({
  day,
  days,
  today,
  locale,
  rows,
  admin,
  labels,
  columns,
  separator,
  weekdayName,
  onSelect,
  onAdd,
  onEdit,
  onRemove,
}: {
  day: { weekday: Weekday; date: string };
  days: { weekday: Weekday; date: string }[];
  today: string;
  locale: 'fr' | 'ar';
  rows: Array<Schedule & { occursOn: string }>;
  admin: boolean;
  labels: { day: string; today: string; add: string; empty: string; missingTeacher: string; missingRoom: string; missingSubject: string; edit: string; remove: string };
  columns: { index: string; time: string; subject: string; teacher: string; className: string; room: string; actions: string; day: string };
  separator: string;
  weekdayName: (weekday: string) => string;
  onSelect: (weekday: Weekday) => void;
  onAdd: (day: { weekday: Weekday; date: string }) => void;
  onEdit: (row: Schedule) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <section className="dk-tt-day" data-today={day.date === today ? 'true' : undefined}>
      <div className="dk-tt-picker" role="tablist" aria-label={labels.day}>
        {days.map((item) => (
          <button className={item.date === today ? 'is-today' : undefined} key={item.weekday} type="button" role="tab" aria-selected={item.weekday === day.weekday} onClick={() => onSelect(item.weekday)}>
            <small>{weekdayShort(item.date, locale)}</small>
            <strong dir="ltr">{dayNumber(item.date)}</strong>
          </button>
        ))}
      </div>
      <header className="dk-tt-dayhead">
        <h2>
          {weekdayName(day.weekday)}
          <span>{dayHeading(day.date, locale)}</span>
          {day.date === today ? <em>{labels.today}</em> : null}
          <span className="dk-tt-count">{rows.length}</span>
        </h2>
        {admin ? <button className="dk-btn dk-tt-add" type="button" onClick={() => onAdd(day)}>{labels.add}</button> : null}
      </header>
      {rows.length === 0 ? <p className="dk-tt-empty">{labels.empty}</p> : (
        <SlotTable
          rows={rows}
          columns={columns}
          admin={admin}
          missingTeacher={labels.missingTeacher}
          missingRoom={labels.missingRoom}
          missingSubject={labels.missingSubject}
          separator={separator}
          editLabel={labels.edit}
          removeLabel={labels.remove}
          onEdit={onEdit}
          onRemove={onRemove}
        />
      )}
    </section>
  );
}

function slotsOn(items: Schedule[], weekday: string, date: string): Array<Schedule & { occursOn: string }> {
  return items
    .filter((item) => occursOn(item, weekday, date))
    .sort((left, right) => left.startTime.localeCompare(right.startTime) || left.className.localeCompare(right.className))
    .map((item) => ({ ...item, occursOn: date }));
}

function SlotTable({
  rows,
  columns,
  admin,
  missingTeacher,
  missingRoom,
  missingSubject,
  separator,
  editLabel,
  removeLabel,
  showDay = false,
  onEdit,
  onRemove,
}: {
  rows: Array<Schedule & { occursOn: string; dayLabel?: string }>;
  columns: { index: string; time: string; subject: string; teacher: string; className: string; room: string; actions: string; day: string };
  admin: boolean;
  missingTeacher: string;
  missingRoom: string;
  missingSubject: string;
  separator: string;
  editLabel: string;
  removeLabel: string;
  showDay?: boolean;
  onEdit: (row: Schedule) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <table className="dk-tt-table">
      <thead>
        <tr>
          <th scope="col">{columns.index}</th>
          {showDay ? <th scope="col">{columns.day}</th> : null}
          <th scope="col">{columns.time}</th>
          <th scope="col">{columns.subject}</th>
          <th scope="col">{columns.teacher}</th>
          <th scope="col">{columns.className}</th>
          <th scope="col">{columns.room}</th>
          {admin ? <th scope="col">{columns.actions}</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const subject = row.subject?.trim();
          const teachers = teacherLabel(row.teachers, missingTeacher, separator);
          const room = displayName(row.roomName, missingRoom);
          return (
            <tr key={`${row.id}-${row.occursOn}`}>
              <td className="dk-tt-index" data-label={columns.index}>{index + 1}</td>
              {showDay ? <td data-label={columns.day}>{row.dayLabel}</td> : null}
              <td className="dk-tt-time" dir="ltr" data-label={columns.time}>{row.startTime} – {row.endTime}</td>
              <td data-label={columns.subject}>
                <span className={subject ? 'dk-subject' : 'dk-subject is-missing'} data-tone={entryTone(subject || row.classId)} title={subject || missingSubject}>{subject || missingSubject}</span>
              </td>
              <td data-label={columns.teacher}><span className={teachers === missingTeacher ? 'is-missing' : undefined} title={teachers}>{teachers}</span></td>
              <td data-label={columns.className}>{displayName(row.className, missingSubject)}</td>
              <td data-label={columns.room}><span className={room === missingRoom ? 'is-missing' : undefined} title={room}>{room}</span></td>
              {admin ? (
                <td data-label={columns.actions}>
                  <span className="dk-tt-actions">
                    <RowAction label={editLabel} icon="edit" onClick={() => onEdit(row)} />
                    <RowAction label={removeLabel} icon="remove" danger onClick={() => onRemove(row.id)} />
                  </span>
                </td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
