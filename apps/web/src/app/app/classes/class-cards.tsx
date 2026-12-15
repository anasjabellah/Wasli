'use client';

import { Icon } from '@/components/app/icons';
import { recordLabel, weekdayLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { StatusBadge } from '@/components/app/ui';
import { classRoom, schedulePreview, sortSlots, subjectTone, type Course, type Slot } from './class-directory';

export function ClassCardList({
  courses,
  schedules,
  scheduleError,
  filtering,
  admin,
  onCreate,
  onOpen,
  onEdit,
  onArchive,
}: {
  courses: Course[];
  schedules: { items: Slot[] } | null;
  scheduleError: string | null;
  filtering: boolean;
  admin: boolean;
  onCreate: () => void;
  onOpen: (course: Course) => void;
  onEdit: (course: Course) => void;
  onArchive: (courseId: string) => void;
}) {
  const { locale, text } = useDash();
  const separator = locale === 'ar' ? '، ' : ', ';
  if (courses.length === 0) {
    return (
      <div className="dk-classes-empty">
        <span className="dk-classes-mark"><Icon name="classes" size={22} /></span>
        <p>{filtering ? text.noClassMatch : text.noClasses}</p>
        {!filtering && admin ? (
          <button className="dk-btn dk-classes-create" type="button" onClick={onCreate}>
            <Icon name="plus" size={16} />
            {text.newClass}
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="dk-class-grid">
      {courses.map((course) => {
        const slots = sortSlots((schedules?.items ?? []).filter((slot) => slot.classId === course.id));
        const room = classRoom(course, schedules ? slots : []);
        return (
          <article className="dk-class-card" key={course.id}>
            <header className="dk-class-card-head">
              <div>
                <h2>{course.name}</h2>
                <div className="dk-class-badges">
                  {course.subject ? <span className={`dk-subject tone-${subjectTone(course.subject)}`}>{course.subject}</span> : null}
                  <StatusBadge status={course.status} label={recordLabel(course.status, locale)} />
                </div>
              </div>
            </header>
            <ul className="dk-class-facts">
              <li>
                <span className="dk-class-fact-icon"><Icon name="students" size={14} /></span>
                <span>{course.students.length} {text.enrolled}</span>
              </li>
              <li>
                <span className="dk-class-fact-icon"><Icon name="teachers" size={14} /></span>
                <span>{course.teachers.map((teacher) => teacher.name).join(separator) || text.noTeacherOnSlot}</span>
              </li>
              <li>
                <span className="dk-class-fact-icon"><Icon name="schedules" size={14} /></span>
                <span>{schedules ? `${slots.length} ${text.scheduleCount}` : scheduleError ? text.unavailable : text.loading}</span>
              </li>
              {room ? (
                <li>
                  <span className="dk-class-fact-icon"><Icon name="rooms" size={14} /></span>
                  <span>{room}</span>
                </li>
              ) : null}
            </ul>
            <SchedulePreview slots={schedules ? slots : null} locale={locale} loading={text.loading} empty={text.noDay} failed={scheduleError ? text.unavailable : null} more={(count) => text.moreSchedules.replace('{count}', String(count))} />
            {admin ? (
              <div className="dk-class-actions">
                <button className="dk-btn ghost" type="button" onClick={() => onOpen(course)}>
                  <Icon name="view" size={15} />
                  {text.details}
                </button>
                <button className="dk-btn ghost" type="button" onClick={() => onEdit(course)}>
                  <Icon name="edit" size={15} />
                  {text.edit}
                </button>
                {course.status === 'ACTIVE' ? (
                  <button className="dk-btn quiet-danger" type="button" onClick={() => onArchive(course.id)}>
                    <Icon name="archive" size={15} />
                    {text.archive}
                  </button>
                ) : null}
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}

function SchedulePreview({ slots, locale, loading, empty, failed, more }: { slots: Slot[] | null; locale: 'fr' | 'ar'; loading: string; empty: string; failed: string | null; more: (count: number) => string }) {
  if (!slots) return <p className="dk-slot-empty">{failed ?? loading}</p>;
  if (slots.length === 0) return <p className="dk-slot-empty">{empty}</p>;
  const { shown, rest } = schedulePreview(slots);
  return (
    <ul className="dk-slot-preview">
      {shown.map((slot) => (
        <li key={slot.id}>
          <span>{weekdayLabel(slot.weekday, locale)}</span>
          <time dir="ltr">{slot.startTime} – {slot.endTime}</time>
        </li>
      ))}
      {rest > 0 ? <li className="dk-slot-more">{more(rest)}</li> : null}
    </ul>
  );
}
