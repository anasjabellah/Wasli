'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { academicLevelText } from './academic-level';
import type { DashLocale, DashText } from './copy';
import { Icon } from './icons';
import { recordLabel } from './labels';
import { studentPageSizes, studentWindow, type StudentPageSize } from './student-page';
import { OverflowPills } from './overflow-pills';
import { EmptyState, RowAction, StatusBadge } from './ui';

export type DirectoryStudent = {
  id: string;
  firstName: string;
  lastName: string;
  status: string;
  academicLevel: string | null;
  classes: { id: string; name: string }[];
  parents: { name: string }[];
};

function joinNames(names: string[], locale: DashLocale, empty: string): string {
  if (names.length === 0) return empty;
  return names.join(locale === 'ar' ? '، ' : ', ');
}

function fill(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((label, [key, value]) => label.replaceAll(`{${key}}`, String(value)), template);
}

export function StudentDirectory({
  students,
  queryKey,
  locale,
  text,
  admin,
  onOpen,
  onEdit,
  onArchive,
}: {
  students: DirectoryStudent[];
  queryKey: string;
  locale: DashLocale;
  text: DashText;
  admin: boolean;
  onOpen: (id: string) => void;
  onEdit: (student: DirectoryStudent) => void;
  onArchive: (id: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<StudentPageSize>(10);
  const queryRef = useRef(queryKey);
  const view = studentWindow(students.length, queryRef.current === queryKey ? page : 1, pageSize);
  const visible = students.slice(view.start, view.end);

  useEffect(() => {
    const filtered = queryRef.current !== queryKey;
    queryRef.current = queryKey;
    const next = studentWindow(students.length, filtered ? 1 : page, pageSize).page;
    if (next !== page) setPage(next);
  }, [queryKey, students.length, page, pageSize]);

  const columns = [text.name, text.academicLevel, text.assigned, text.parent, text.status, text.actions];
  const range = view.total === 0
    ? fill(text.studentCount, { count: 0 })
    : fill(view.total === 1 ? text.showingStudentsOne : text.showingStudents, {
        from: view.from,
        to: view.to,
        total: view.total,
      });
  const countLabel = fill(view.total === 1 ? text.studentCountOne : text.studentCount, { count: view.total });
  const pageLabel = fill(text.pageStatus, { page: view.page, pages: view.pages });

  return (
    <section className="dk-students">
      {students.length === 0 ? <EmptyState icon="students">{text.noStudents}</EmptyState> : (
        <>
          <div className="dk-students-table">
            <table className="dk-table">
              <colgroup>
                <col className="dk-col-name" />
                <col className="dk-col-level" />
                <col className="dk-col-class" />
                <col className="dk-col-parent" />
                <col className="dk-col-status" />
                <col className="dk-col-actions" />
              </colgroup>
              <thead>
                <tr>
                  {columns.map((column) => <th key={column} scope="col">{column}</th>)}
                </tr>
              </thead>
              <tbody>
                {visible.map((student) => {
                  const facts = studentFacts(student, locale, text.unavailable);
                  return (
                    <tr key={student.id}>
                      <td>
                        <StudentIdentity student={student} name={facts.name} />
                      </td>
                      <td>{facts.level}</td>
                      <td><OverflowPills items={student.classes} empty={text.unavailable} extraTemplate={text.moreClassesLabel} extraOne={text.moreClassesOne} listLabel={text.assignedClasses} /></td>
                      <td>{facts.parents}</td>
                      <td><StatusBadge status={student.status} label={recordLabel(student.status, locale)} /></td>
                      <td>
                        <StudentActions student={student} text={text} admin={admin} onOpen={onOpen} onEdit={onEdit} onArchive={onArchive} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="dk-students-cards">
            {visible.map((student) => {
              const facts = studentFacts(student, locale, text.unavailable);
              return (
                <article className="dk-student-card" key={student.id}>
                  <header>
                    <StudentIdentity student={student} name={facts.name} />
                    <StatusBadge status={student.status} label={recordLabel(student.status, locale)} />
                  </header>
                  <dl>
                    <div><dt>{text.academicLevel}</dt><dd>{facts.level}</dd></div>
                    <div><dt>{text.assigned}</dt><dd><OverflowPills items={student.classes} empty={text.unavailable} extraTemplate={text.moreClassesLabel} extraOne={text.moreClassesOne} listLabel={text.assignedClasses} /></dd></div>
                    <div><dt>{text.parent}</dt><dd>{facts.parents}</dd></div>
                  </dl>
                  <StudentActions student={student} text={text} admin={admin} onOpen={onOpen} onEdit={onEdit} onArchive={onArchive} />
                </article>
              );
            })}
          </div>
        </>
      )}
      <footer className="dk-pager">
        <div className="dk-pager-summary">
          <p className="dk-pager-range" aria-live="polite">{view.total === 0 ? countLabel : range}</p>
          {view.total > 0 ? <p className="dk-pager-total">{countLabel}</p> : null}
        </div>
        <div className="dk-pager-controls">
          <label className="dk-pager-size">
            <span>{text.rowsPerPage}</span>
            <select
              aria-label={text.rowsPerPage}
              value={pageSize}
              onChange={(event) => {
                const next = Number(event.target.value);
                setPageSize(next === 20 || next === 50 ? next : 10);
                setPage(1);
              }}
            >
              {studentPageSizes.map((size) => <option key={size} value={size}>{size}</option>)}
            </select>
          </label>
          <nav className="dk-pager-nav" aria-label={text.pagination}>
            <button className="dk-btn ghost dk-pager-prev" type="button" disabled={view.page <= 1} onClick={() => setPage(view.page - 1)}>
              <Icon name="chevron" size={16} />
              {text.previousPage}
            </button>
            <span className="dk-pager-page">{pageLabel}</span>
            <button className="dk-btn ghost dk-pager-next" type="button" disabled={view.page >= view.pages} onClick={() => setPage(view.page + 1)}>
              {text.nextPage}
              <Icon name="chevron" size={16} />
            </button>
          </nav>
        </div>
      </footer>
    </section>
  );
}

function studentFacts(student: DirectoryStudent, locale: DashLocale, empty: string) {
  return {
    name: `${student.firstName} ${student.lastName}`,
    level: academicLevelText(student.academicLevel, locale) ?? empty,
    parents: joinNames(student.parents.map((parent) => parent.name), locale, empty),
  };
}

function StudentIdentity({ student, name }: { student: DirectoryStudent; name: string }) {
  const mark = `${Array.from(student.firstName.trim())[0] ?? ''}${Array.from(student.lastName.trim())[0] ?? ''}`.toLocaleUpperCase();
  const tone = Array.from(student.id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  return (
    <span className="dk-student-id">
      <span className={`dk-avatar tone-${tone}`} aria-hidden="true">{mark}</span>
      <Link className="dk-student-name" href={`/app/students/${student.id}`}>{name}</Link>
    </span>
  );
}

function StudentActions({
  student,
  text,
  admin,
  onOpen,
  onEdit,
  onArchive,
}: {
  student: DirectoryStudent;
  text: DashText;
  admin: boolean;
  onOpen: (id: string) => void;
  onEdit: (student: DirectoryStudent) => void;
  onArchive: (id: string) => void;
}) {
  return (
    <span className="dk-row-actions">
      <RowAction label={text.details} icon="view" onClick={() => onOpen(student.id)} />
      {admin ? <RowAction label={text.edit} icon="edit" onClick={() => onEdit(student)} /> : null}
      {admin ? <RowAction label={text.archive} icon="archive" danger onClick={() => onArchive(student.id)} /> : null}
    </span>
  );
}
