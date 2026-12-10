'use client';

import { Children, cloneElement, isValidElement, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { controlValue, dialogDismissStack, escapeAction, formSnapshot } from './dialog-dismiss';
import { Icon, type IconName } from './icons';
import { useDash } from './locale';

export function PageHeader({
  title,
  lede,
  meta,
  children,
}: {
  title: string;
  lede?: string;
  meta?: string;
  children?: ReactNode;
}) {
  return (
    <header className="dk-page-head">
      <div>
        {meta ? <p className="dk-kicker">{meta}</p> : null}
        <h1>{title}</h1>
        {lede ? <p>{lede}</p> : null}
      </div>
      {children ? <div className="dk-page-actions">{children}</div> : null}
    </header>
  );
}

export function StatCard({
  label,
  value,
  href,
  icon,
  accent,
}: {
  label: string;
  value: number | string;
  href?: string;
  icon: IconName;
  accent?: 'lime' | 'blue' | 'navy' | 'violet';
}) {
  const body = (
    <>
      <span className={accent ? `dk-stat-icon ${accent}` : 'dk-stat-icon'}><Icon name={icon} size={18} /></span>
      <span>{label}</span>
      <strong>{value}</strong>
    </>
  );
  if (href) return <Link href={href} className="dk-stat">{body}</Link>;
  return <article className="dk-stat">{body}</article>;
}

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return <span className={`dk-badge s-${status.toLowerCase()}`}>{label}</span>;
}

export function SearchBar({
  label,
  value,
  placeholder,
  onChange,
  onSubmit,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="dk-search"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Icon name="search" size={16} />
      <input aria-label={label} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </form>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="dk-filters">{children}</div>;
}

export function RowAction({
  label,
  icon,
  danger = false,
  onClick,
}: {
  label: string;
  icon: IconName;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button className={danger ? 'dk-row-btn danger' : 'dk-row-btn'} type="button" data-tooltip={label} aria-label={label} onClick={onClick}>
      <Icon name={icon} size={16} />
    </button>
  );
}

export function DataTable({
  columns,
  rows,
  empty,
}: {
  columns: string[];
  rows: { id: string; cells: ReactNode[] }[];
  empty: string;
}) {
  if (rows.length === 0) return <EmptyState>{empty}</EmptyState>;
  return (
    <div className="dk-sheet">
      <table className="dk-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {row.cells.map((cell, index) => (
                <td key={`${row.id}-${columns[index] ?? index}`} data-label={columns[index] ?? ''}>
                  {typeof cell === 'string' || typeof cell === 'number' ? <span className="dk-clip" title={String(cell)}>{cell}</span> : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TextInput({
  label,
  value,
  onChange,
  error,
  type = 'text',
  required,
  disabled,
  dir,
  maxLength,
  min,
  max,
  placeholder,
  onBlur,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: 'text' | 'email' | 'tel' | 'date' | 'time' | 'number' | 'password';
  required?: boolean;
  disabled?: boolean;
  dir?: 'ltr' | 'rtl';
  maxLength?: number;
  min?: number;
  max?: number;
  placeholder?: string;
  onBlur?: (value: string) => void;
}) {
  return (
    <label className={error ? 'invalid' : undefined}>
      {label}
      <input
        className="dk-field"
        type={type}
        required={required}
        disabled={disabled}
        dir={dir}
        maxLength={maxLength}
        min={min}
        max={max}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur ? (event) => onBlur(event.target.value) : undefined}
      />
      {error ? <span className="dk-field-error" role="alert">{error}</span> : null}
    </label>
  );
}

export function AreaInput({
  label,
  value,
  onChange,
  error,
  maxLength,
  onBlur,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  maxLength?: number;
  onBlur?: (value: string) => void;
}) {
  return (
    <label className={error ? 'invalid' : undefined}>
      {label}
      <textarea className="dk-field" maxLength={maxLength} aria-invalid={error ? true : undefined} value={value} onChange={(event) => onChange(event.target.value)} onBlur={onBlur ? (event) => onBlur(event.target.value) : undefined} />
      {error ? <span className="dk-field-error" role="alert">{error}</span> : null}
    </label>
  );
}

export function SelectInput({
  label,
  value,
  onChange,
  error,
  required,
  disabled,
  onBlur,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  onBlur?: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className={error ? 'invalid' : undefined}>
      {label}
      <select className="dk-field" required={required} disabled={disabled} aria-invalid={error ? true : undefined} value={value} onChange={(event) => onChange(event.target.value)} onBlur={onBlur ? (event) => onBlur(event.target.value) : undefined}>
        {children}
      </select>
      {error ? <span className="dk-field-error" role="alert">{error}</span> : null}
    </label>
  );
}

export function EmptyState({ children, icon }: { children: ReactNode; icon?: IconName }) {
  return (
    <div className="dk-empty">
      {icon ? <Icon name={icon} size={22} /> : null}
      <p>{children}</p>
    </div>
  );
}

export function LoadingState({ children }: { children: ReactNode }) {
  return <p className="dk-loading">{children}</p>;
}

export function ErrorState({ message, retry, onRetry }: { message: string; retry: string; onRetry: () => void }) {
  return (
    <div className="dk-error-card">
      <p>{message}</p>
      <button className="dk-btn" type="button" onClick={onRetry}>{retry}</button>
    </div>
  );
}

const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function readSnapshot(root: HTMLElement | null): string {
  if (!root) return '';
  const controls = [...root.querySelectorAll('input, select, textarea')].filter((node) => !node.closest('[data-snapshot-ignore]'));
  return formSnapshot(controls.map((node) => {
    if (node instanceof HTMLInputElement) return controlValue({ type: node.type, value: node.value, checked: node.checked });
    if (node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement) return controlValue({ type: node.type, value: node.value, checked: false });
    return '';
  }));
}

function inDialogLayer(panel: HTMLElement, node: Node): boolean {
  if (panel.contains(node)) return true;
  return node instanceof Element && Boolean(node.closest('.dk-multi-pop'));
}

function trapTab(event: KeyboardEvent, node: HTMLElement): void {
  const items = [...document.querySelectorAll<HTMLElement>(focusableSelector)].filter((item) => !item.hasAttribute('disabled') && inDialogLayer(node, item));
  if (items.length === 0) {
    event.preventDefault();
    node.focus({ preventScroll: true });
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  const outside = !(active instanceof Node) || !inDialogLayer(node, active);
  if (event.shiftKey && (active === first || active === node || outside)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || outside)) {
    event.preventDefault();
    first.focus();
  }
}

function useModalLayer(open: boolean, panelRef: RefObject<HTMLDivElement | null>, onEscape: () => void): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    const layer = { onEscape: () => onEscapeRef.current() };
    const remove = dialogDismissStack.mount(layer);
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.focus({ preventScroll: true });

    function onKey(event: KeyboardEvent): void {
      if (dialogDismissStack.top() !== layer) return;
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        event.preventDefault();
        layer.onEscape();
        return;
      }
      if (event.key === 'Tab' && panel) trapTab(event, panel);
    }

    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      remove();
      const target = previouslyFocused;
      requestAnimationFrame(() => {
        if (target && document.contains(target)) target.focus({ preventScroll: true });
      });
    };
  }, [open, panelRef]);
}

/** Keep the dialog header fixed, scroll the fields, and pin the trailing buttons. */
function arrangeDialogContent(children: ReactNode): ReactNode {
  if (!isValidElement<{ className?: string; children?: ReactNode }>(children) || children.type !== 'form') {
    return <div className="dk-dialog-body">{children}</div>;
  }
  const nodes = Children.toArray(children.props.children).filter((node) => typeof node !== 'string' || node.trim() !== '');
  const className = `${children.props.className ?? ''} dk-dialog-form`.trim();
  const foot: ReactNode[] = [];
  while (nodes.length > 0 && isValidElement(nodes.at(-1)) && (nodes.at(-1) as ReactElement).type === 'button') {
    const button = nodes.pop();
    if (button) foot.unshift(button);
  }
  if (foot.length === 0) {
    return cloneElement(children, { className }, <div className="dk-dialog-body">{nodes}</div>);
  }
  return cloneElement(
    children,
    { className },
    <div className="dk-dialog-body">{nodes}</div>,
    <div className="dk-dialog-foot">{foot}</div>,
  );
}

function ModalFrame({
  open,
  panelRef,
  titleId,
  role,
  onEscape,
  onBackdrop,
  wide = false,
  panelClass = '',
  children,
}: {
  open: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
  titleId: string;
  role: 'dialog' | 'alertdialog';
  onEscape: () => void;
  onBackdrop?: () => void;
  wide?: boolean;
  panelClass?: string;
  children: ReactNode;
}) {
  const { text } = useDash();
  useModalLayer(open, panelRef, onEscape);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className={text.dir === 'rtl' ? 'dk-modal rtl' : 'dk-modal'}
      dir={text.dir}
      role="presentation"
      onPointerDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (onBackdrop) onBackdrop();
        else event.preventDefault();
      }}
    >
      <div ref={panelRef} className={['dk-dialog', wide ? 'wide' : '', panelClass].filter(Boolean).join(' ')} role={role} aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function DialogHeading({
  titleId,
  title,
  closeLabel,
  onClose,
  accessory,
  lede,
  mark,
  meta,
}: {
  titleId: string;
  title: string;
  closeLabel: string;
  onClose: () => void;
  accessory?: ReactNode;
  lede?: string;
  mark?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <div className={accessory ? 'dk-dialog-head has-accessory' : 'dk-dialog-head'}>
      {mark ? <span className="dk-dialog-mark" aria-hidden="true">{mark}</span> : null}
      <div className="dk-dialog-title">
        <div className="dk-dialog-heading">
          <h2 id={titleId}>{title}</h2>
          {meta}
          {lede ? <p className="dk-dialog-lede">{lede}</p> : null}
        </div>
        {accessory}
      </div>
      <button className="dk-icon-btn" type="button" aria-label={closeLabel} onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

export function ConfirmationDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { text } = useDash();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  return (
    <ModalFrame open={open} panelRef={panelRef} titleId={titleId} role="alertdialog" onEscape={() => onCloseRef.current()}>
      <DialogHeading titleId={titleId} title={title} closeLabel={text.closeDialog} onClose={onClose} />
      <div className="dk-dialog-body">
        <p>{body}</p>
      </div>
      <div className="dk-dialog-foot">
        <button className="dk-btn ghost" type="button" onClick={onClose}>{cancelLabel}</button>
        <button className="dk-btn" type="button" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </ModalFrame>
  );
}

export function DetailsDialog({
  open,
  title,
  lede,
  onClose,
  wide = true,
  panelClass = '',
  accessory,
  mark,
  meta,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  lede?: string;
  onClose: () => void;
  wide?: boolean;
  panelClass?: string;
  accessory?: ReactNode;
  mark?: ReactNode;
  meta?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { text } = useDash();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  return (
    <ModalFrame open={open} panelRef={panelRef} titleId={titleId} role="dialog" wide={wide} panelClass={panelClass} onEscape={() => onCloseRef.current()} onBackdrop={() => onCloseRef.current()}>
      <DialogHeading titleId={titleId} title={title} lede={lede} closeLabel={text.closeDialog} onClose={onClose} accessory={accessory} mark={mark} meta={meta} />
      <div className="dk-dialog-body">{children}</div>
      {footer ? <div className="dk-dialog-foot">{footer}</div> : null}
    </ModalFrame>
  );
}

export function FormDialog({
  open,
  title,
  lede,
  mark,
  onClose,
  wide = false,
  panelClass = '',
  backdrop = 'hold',
  children,
}: {
  open: boolean;
  title: string;
  lede?: string;
  mark?: ReactNode;
  onClose: () => void;
  wide?: boolean;
  panelClass?: string;
  backdrop?: 'hold' | 'safe';
  children: ReactNode;
}) {
  const { text } = useDash();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const baseline = useRef('');
  const [confirming, setConfirming] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    if (!open) {
      setConfirming(false);
      return;
    }
    baseline.current = readSnapshot(panelRef.current);
  }, [open]);

  function dismissFromEscape(): void {
    if (escapeAction(baseline.current, readSnapshot(panelRef.current)) === 'close') onCloseRef.current();
    else setConfirming(true);
  }

  function dismissFromBackdrop(): void {
    if (backdrop !== 'safe') return;
    if (escapeAction(baseline.current, readSnapshot(panelRef.current)) === 'close') onCloseRef.current();
  }

  return (
    <>
      <ModalFrame open={open} panelRef={panelRef} titleId={titleId} role="dialog" wide={wide} panelClass={panelClass} onEscape={dismissFromEscape} onBackdrop={backdrop === 'safe' ? dismissFromBackdrop : undefined}>
        <DialogHeading titleId={titleId} title={title} lede={lede} mark={mark} closeLabel={text.closeDialog} onClose={onClose} />
        {arrangeDialogContent(children)}
      </ModalFrame>
      <ConfirmationDialog
        open={open && confirming}
        title={text.discardTitle}
        body={text.discardBody}
        confirmLabel={text.discard}
        cancelLabel={text.cancel}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          onCloseRef.current();
        }}
      />
    </>
  );
}
