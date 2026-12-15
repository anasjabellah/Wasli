'use client';

import { Icon } from '@/components/app/icons';
import { recordLabel, weekdayLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { StatusBadge } from '@/components/app/ui';
import { classInitials, roomNames, type Course, type Slot, type Student, type Teacher } from './class-directory';

export function ClassProfile({
  course,
  slots,
  scheduleError,
  students,
  teachers,
  locale,
  admin,
  formError,
  onAddStudent,
  onAddTeacher,
  onDropStudent,
  onDropTeacher,
}: {
  course: Course;
  slots: Slot[] | null;
  scheduleError: string | null;
  students: Student[];
  teachers: Teacher[];
  locale: 'fr' | 'ar';
  admin: boolean;
  formError: string;
  onAddStudent: () => void;
  onAddTeacher: () => void;
  onDropStudent: (student: Course['students'][number]) => void;
  onDropTeacher: (teacher: Course['teachers'][number]) => void;
}) {
  const { text } = useDash();
  const separator = locale === 'ar' ? '، ' : ', ';
  const rooms = roomNames(course, slots ?? []);
  const sessionValue = slots ? String(slots.length) : scheduleError ? text.unavailable : text.loading;
  const studentStatus = new Map(students.map((student) => [student.id, student.status]));
  const teacherStatus = new Map(teachers.map((teacher) => [teacher.id, teacher.status]));
  return (
    <>
      <div className="dk-profile-stats">
        <ProfileStat icon="students" label={text.students} value={String(course.students.length)} />
        <ProfileStat icon="teachers" label={text.teachers} value={String(course.teachers.length)} />
        <ProfileStat icon="schedules" label={text.scheduleCount} value={sessionValue} />
        <ProfileStat icon="rooms" label={text.pages['/app/rooms']} value={slots ? String(rooms.length) : scheduleError ? text.unavailable : text.loading} />
      </div>
      <section className="dk-profile-section" aria-labelledby="class-students">
        <div className="dk-profile-section-head">
          <h3 id="class-students">{text.students}</h3>
          {admin ? <button className="dk-btn ghost" type="button" onClick={onAddStudent}><Icon name="plus" size={14} />{text.enroll}</button> : null}
        </div>
        {course.students.length === 0 ? <p className="dk-profile-empty">{text.noStudents}</p> : (
          <ul className="dk-profile-people">
            {course.students.map((student) => {
              const status = studentStatus.get(student.studentId);
              return (
                <li key={student.enrollmentId}>
                  <span className="dk-profile-avatar" aria-hidden="true">{classInitials(student.name)}</span>
                  <span className="dk-profile-copy">
                    <strong>{student.name}</strong>
                    {status ? <span className="dk-profile-meta"><StatusBadge status={status} label={recordLabel(status, locale)} /></span> : null}
                  </span>
                  {admin ? <button className="dk-btn ghost dk-profile-remove" type="button" onClick={() => onDropStudent(student)}><Icon name="remove" size={14} />{text.remove}</button> : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="dk-profile-section" aria-labelledby="class-teachers">
        <div className="dk-profile-section-head">
          <h3 id="class-teachers">{text.teachers}</h3>
          {admin ? <button className="dk-btn ghost" type="button" onClick={onAddTeacher}><Icon name="plus" size={14} />{text.assignTeacher}</button> : null}
        </div>
        {course.teachers.length === 0 ? <p className="dk-profile-empty">{text.noTeachers}</p> : (
          <ul className="dk-profile-people">
            {course.teachers.map((teacher) => {
              const status = teacherStatus.get(teacher.teacherUserId);
              return (
                <li key={teacher.assignmentId}>
                  <span className="dk-profile-avatar" aria-hidden="true">{classInitials(teacher.name)}</span>
                  <span className="dk-profile-copy">
                    <strong>{teacher.name}</strong>
                    <span className="dk-profile-meta">
                      {course.subject ? <small>{course.subject}</small> : null}
                      {status ? <StatusBadge status={status} label={recordLabel(status, locale)} /> : null}
                    </span>
                  </span>
                  {admin ? <button className="dk-btn ghost dk-profile-remove" type="button" onClick={() => onDropTeacher(teacher)}><Icon name="remove" size={14} />{text.remove}</button> : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="dk-profile-section" aria-labelledby="class-schedule">
        <div className="dk-profile-section-head"><h3 id="class-schedule">{text.pages['/app/schedules']}</h3></div>
        {!slots ? <p className="dk-profile-empty">{scheduleError ?? text.loading}</p> : slots.length === 0 ? <p className="dk-profile-empty">{text.noSchedules}</p> : (
          <ul className="dk-profile-slots">
            {slots.map((slot) => {
              const taught = slot.teachers?.filter(Boolean);
              const teacherLine = taught && taught.length > 0 ? taught.join(separator) : course.teachers.map((teacher) => teacher.name).join(separator);
              const subject = slot.subject?.trim() || course.subject?.trim() || '';
              const room = slot.roomName?.trim() || course.room?.trim() || '';
              return (
                <li key={slot.id}>
                  <strong>{weekdayLabel(slot.weekday, locale)}</strong>
                  <time dir="ltr">{slot.startTime} – {slot.endTime}</time>
                  <span className="dk-profile-copy">
                    <span>{room || text.noRoomOnSlot}</span>
                    {subject || teacherLine ? <small>{[subject, teacherLine || text.noTeacherOnSlot].filter(Boolean).join(separator)}</small> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section className="dk-profile-section" aria-labelledby="class-rooms">
        <div className="dk-profile-section-head"><h3 id="class-rooms">{text.pages['/app/rooms']}</h3></div>
        {!slots && !course.room ? <p className="dk-profile-empty">{scheduleError ?? text.loading}</p> : rooms.length === 0 ? <p className="dk-profile-empty">{text.noRoomOnSlot}</p> : (
          <ul className="dk-profile-rooms">
            {rooms.map((room) => <li key={room}><Icon name="rooms" size={14} />{room}</li>)}
          </ul>
        )}
      </section>
      {formError ? <p className="dk-error" role="alert">{formError}</p> : null}
    </>
  );
}

function ProfileStat({ icon, label, value }: { icon: 'students' | 'teachers' | 'schedules' | 'rooms'; label: string; value: string }) {
  return (
    <article className="dk-profile-stat">
      <span><Icon name={icon} size={14} />{label}</span>
      <strong>{value}</strong>
    </article>
  );
}
