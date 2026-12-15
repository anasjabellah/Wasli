'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DashLocale, DashText } from './copy';
import { Icon, type IconName } from './icons';
import { recordLabel } from './labels';
import { OverflowPills } from './overflow-pills';
import type { ParentRow } from './parent-page';
import { readableInitials } from './person-mark';
import { studentPageSizes, studentWindow, type StudentPageSize } from './student-page';
import { EmptyState, StatusBadge } from './ui';

function fill(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((label, [key, value]) => label.replaceAll(`{${key}}`, String(value)), template);
}

export function ParentDirectory({
  parents,
  queryKey,
  empty,
  locale,
  text,
  onOpen,
  onEdit,
  onLink,
  busy = false,
}: {
  parents: ParentRow[];
  queryKey: string;
  empty: string;
  locale: DashLocale;
  text: DashText;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onLink: (id: string) => void;
  busy?: boolean;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<StudentPageSize>(10);
  const queryRef = useRef(queryKey);
  const view = studentWindow(parents.length, queryRef.current === queryKey ? page : 1, pageSize);
  const visible = parents.slice(view.start, view.end);

  useEffect(() => {
    const filtered = queryRef.current !== queryKey;
    queryRef.current = queryKey;
    const next = studentWindow(parents.length, filtered ? 1 : page, pageSize).page;
    if (next !== page) setPage(next);
  }, [queryKey, parents.length, page, pageSize]);

  const columns = [text.parent, text.email, text.phone, text.children, text.status, text.actions];
  const range = view.total === 0
    ? fill(text.parentCount, { count: 0 })
    : fill(view.total === 1 ? text.showingParentsOne : text.showingParents, {
        from: view.from,
        to: view.to,
        total: view.total,
      });
  const countLabel = fill(view.total === 1 ? text.parentCountOne : text.parentCount, { count: view.total });
  const pageLabel = fill(text.pageStatus, { page: view.page, pages: view.pages });
  const filteredEmpty = parents.length === 0;

  return (
    <section className="dk-students dk-parents" aria-busy={busy || undefined}>
      {filteredEmpty ? <EmptyState icon="parents">{empty}</EmptyState> : (
        <>
          <div className="dk-students-table">
            <table className="dk-table">
              <colgroup>
                <col className="dk-col-name" />
                <col className="dk-col-email" />
                <col className="dk-col-phone" />
                <col className="dk-col-children" />
                <col className="dk-col-status" />
                <col className="dk-col-actions" />
              </colgroup>
              <thead>
                <tr>
                  {columns.map((column) => <th key={column} scope="col">{column}</th>)}
                </tr>
              </thead>
              <tbody>
                {visible.map((parent) => (
                  <tr key={parent.id}>
                    <td><ParentIdentity parent={parent} onOpen={onOpen} /></td>
                    <td><span className="dk-contact" dir="ltr" title={parent.email}>{parent.email}</span></td>
                    <td>{parent.phone ? <span className="dk-contact" dir="ltr" title={parent.phone}>{parent.phone}</span> : <span className="dk-quiet">{text.unavailable}</span>}</td>
                    <td><ChildPills parent={parent} text={text} /></td>
                    <td><StatusBadge status={parent.status} label={recordLabel(parent.status, locale)} /></td>
                    <td><ParentActions parent={parent} text={text} onOpen={onOpen} onEdit={onEdit} onLink={onLink} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="dk-students-cards">
            {visible.map((parent) => (
              <article className="dk-student-card" key={parent.id}>
                <header>
                  <ParentIdentity parent={parent} onOpen={onOpen} />
                  <div className="dk-card-tools">
                    <StatusBadge status={parent.status} label={recordLabel(parent.status, locale)} />
                    <ParentActions parent={parent} text={text} onOpen={onOpen} onEdit={onEdit} onLink={onLink} />
                  </div>
                </header>
                <dl>
                  <div><dt>{text.email}</dt><dd><span className="dk-contact" dir="ltr" title={parent.email}>{parent.email}</span></dd></div>
                  <div><dt>{text.phone}</dt><dd>{parent.phone ? <span className="dk-contact" dir="ltr" title={parent.phone}>{parent.phone}</span> : text.unavailable}</dd></div>
                  <div><dt>{text.children}</dt><dd><ChildPills parent={parent} text={text} /></dd></div>
                </dl>
              </article>
            ))}
          </div>
        </>
      )}
      <footer className="dk-pager">
        <div className="dk-pager-summary">
          <p className="dk-pager-range" aria-live="polite">{view.total === 0 ? countLabel : range}</p>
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

function ParentIdentity({ parent, onOpen }: { parent: ParentRow; onOpen: (id: string) => void }) {
  const name = `${parent.firstName} ${parent.lastName}`;
  const mark = readableInitials(parent.firstName, parent.lastName);
  const tone = Array.from(parent.id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  return (
    <span className="dk-student-id">
      <span className={`dk-avatar tone-${tone}`} aria-hidden="true">{mark}</span>
      <button className="dk-student-name" type="button" dir="auto" onClick={() => onOpen(parent.id)}>{name}</button>
    </span>
  );
}

function ChildPills({ parent, text }: { parent: ParentRow; text: DashText }) {
  return (
    <OverflowPills
      items={parent.children.map((child) => ({ id: child.linkId ?? child.studentId, name: child.studentName }))}
      empty={text.noChildren}
      extraTemplate={text.moreChildrenLabel}
      extraOne={text.moreChildrenOne}
      listLabel={text.linkedChildren}
      limit={1}
      isolate
      plain
      catalog
      countWord={text.moreChildrenCount}
      countWordOne={text.moreChildrenCountOne}
    />
  );
}

function ParentActions({
  parent,
  text,
  onOpen,
  onEdit,
  onLink,
}: {
  parent: ParentRow;
  text: DashText;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onLink: (id: string) => void;
}) {
  return (
    <span className="dk-row-actions">
      <ParentAction icon="view" label={text.details} text={text.details} onClick={() => onOpen(parent.id)} />
      <ParentAction icon="edit" label={text.edit} onClick={() => onEdit(parent.id)} />
      <ParentAction icon="link" label={text.linkChild} onClick={() => onLink(parent.id)} />
    </span>
  );
}

function ParentAction({
  icon,
  label,
  text,
  onClick,
}: {
  icon: IconName;
  label: string;
  text?: string;
  onClick: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const [tip, setTip] = useState<{ top: number; left: number } | null>(null);

  function place(event: React.PointerEvent<HTMLButtonElement> | React.FocusEvent<HTMLButtonElement>): void {
    if (text) return;
    if ('pointerType' in event && event.pointerType !== 'mouse') return;
    if (!('pointerType' in event) && !event.currentTarget.matches(':focus-visible')) return;
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    setTip({ top: rect.top, left: rect.left + rect.width / 2 });
  }

  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [tip]);

  return (
    <>
      <button
        ref={button}
        className={text ? 'dk-row-btn dk-row-label' : 'dk-row-btn'}
        type="button"
        aria-label={label}
        onClick={onClick}
        onPointerEnter={place}
        onFocus={place}
        onBlur={() => setTip(null)}
        onPointerLeave={() => setTip(null)}
      >
        <Icon name={icon} size={16} />
        {text ? <span>{text}</span> : <span className="dk-row-touch" aria-hidden="true">{label}</span>}
      </button>
      {tip ? createPortal(<span className="dk-row-tip" style={{ top: tip.top, left: tip.left }} role="tooltip">{label}</span>, document.body) : null}
    </>
  );
}
