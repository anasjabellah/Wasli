'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { classPreview, placePopover } from './student-page';

function fill(template: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((label, [key, value]) => label.replaceAll(`{${key}}`, String(value)), template);
}

function finePointer(): boolean {
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

export function OverflowPills({
  items,
  empty,
  extraTemplate,
  extraOne,
  listLabel,
  limit = 2,
  isolate = false,
  plain = false,
  catalog = false,
  countWord,
  countWordOne,
}: {
  items: { id: string; name: string }[];
  empty: string;
  extraTemplate: string;
  extraOne: string;
  listLabel: string;
  limit?: number;
  isolate?: boolean;
  plain?: boolean;
  catalog?: boolean;
  countWord?: string;
  countWordOne?: string;
}) {
  const preview = classPreview(items, limit);
  const hidden = items.slice(preview.shown.length);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<{ top: number; left: number; maxHeight: number | null; dir: 'rtl' | 'ltr'; side: 'above' | 'below' } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const hoverCount = useRef(0);
  const closeTimer = useRef<number | null>(null);
  const fromPointer = useRef(false);
  const openReason = useRef<'pointer' | 'keyboard'>('pointer');
  const gaveFocus = useRef(false);
  const ignoreFocus = useRef(false);
  const listId = useId();
  const extraLabel = preview.extra === 1 ? extraOne : fill(extraTemplate, { count: preview.extra });

  function clearClose(): void {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }

  function show(): void {
    clearClose();
    setOpen(true);
  }

  function hide(): void {
    clearClose();
    hoverCount.current = 0;
    setOpen(false);
  }

  function hideSoon(): void {
    clearClose();
    closeTimer.current = window.setTimeout(() => {
      if (hoverCount.current > 0) return;
      const active = document.activeElement;
      if (buttonRef.current === active || popRef.current?.contains(active)) return;
      setOpen(false);
    }, 160);
  }

  useLayoutEffect(() => {
    if (!open) {
      gaveFocus.current = false;
      return;
    }
    const anchor = buttonRef.current;
    const pop = popRef.current;
    if (!anchor || !pop) return;

    function place(): void {
      const currentAnchor = buttonRef.current;
      const currentPop = popRef.current;
      if (!currentAnchor || !currentPop) return;
      const rect = currentAnchor.getBoundingClientRect();
      const bar = document.querySelector('.dk-top')?.getBoundingClientRect();
      const minTop = bar && bar.bottom > 0 ? Math.max(8, Math.round(bar.bottom) + 4) : 8;
      if (rect.bottom <= minTop || rect.top >= window.innerHeight - 8) {
        hide();
        return;
      }
      const body = currentPop.querySelector('.dk-class-pop-body');
      if (body instanceof HTMLElement) body.style.maxHeight = 'none';
      const dir = getComputedStyle(currentAnchor).direction === 'rtl' ? 'rtl' : 'ltr';
      currentPop.dir = dir;
      const measured = currentPop.offsetHeight;
      const next = placePopover({
        anchor: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left },
        width: currentPop.offsetWidth,
        height: measured,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        dir,
        minTop,
      });
      const maxHeight = next.maxHeight < measured - 1 ? next.maxHeight : null;
      if (body instanceof HTMLElement) body.style.maxHeight = maxHeight === null ? 'none' : `${maxHeight}px`;
      setBox((current) => (
        current
        && current.top === next.top
        && current.left === next.left
        && current.maxHeight === maxHeight
        && current.side === next.side
        && current.dir === dir
          ? current
          : { top: next.top, left: next.left, maxHeight, side: next.side, dir }
      ));
    }

    function onKey(event: KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      const restore = popRef.current?.contains(document.activeElement) ?? false;
      hide();
      if (!restore) return;
      ignoreFocus.current = true;
      buttonRef.current?.focus();
      queueMicrotask(() => { ignoreFocus.current = false; });
    }
    function onPointer(event: PointerEvent): void {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (buttonRef.current?.contains(target) || popRef.current?.contains(target)) return;
      hide();
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, extraLabel]);

  useLayoutEffect(() => {
    if (!open || !box || openReason.current !== 'keyboard' || gaveFocus.current) return;
    gaveFocus.current = true;
    popRef.current?.focus();
  }, [open, box]);

  useEffect(() => () => clearClose(), []);

  if (items.length === 0) return <span className="dk-quiet">{empty}</span>;
  const rootClass = plain ? 'dk-child-names' : isolate ? 'dk-class-pills dk-name-isolate' : 'dk-class-pills';
  const listed = catalog ? items : hidden;
  const popClass = `${isolate || catalog ? 'dk-class-pop dk-name-isolate' : 'dk-class-pop'}${catalog ? ' dk-child-pop' : ''}`;
  return (
    <span className={rootClass}>
      {preview.shown.map((item) => plain ? (
        <span className="dk-child-name" key={item.id} title={item.name} dir="auto">{item.name}</span>
      ) : (
        <span className="dk-class-pill" key={item.id} title={item.name} dir={isolate ? 'auto' : undefined}>{item.name}</span>
      ))}
      {preview.extra > 0 ? (
        <button
          ref={buttonRef}
          className={plain ? 'dk-child-more' : 'dk-class-more'}
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          aria-haspopup="dialog"
          aria-label={extraLabel}
          onPointerDown={() => { fromPointer.current = true; }}
          onPointerEnter={() => {
            if (!finePointer()) return;
            openReason.current = 'pointer';
            hoverCount.current += 1;
            show();
          }}
          onPointerLeave={() => {
            if (!finePointer()) return;
            hoverCount.current = Math.max(0, hoverCount.current - 1);
            hideSoon();
          }}
          onFocus={() => {
            if (ignoreFocus.current) return;
            openReason.current = fromPointer.current ? 'pointer' : 'keyboard';
            fromPointer.current = false;
            show();
          }}
          onBlur={(event) => {
            const next = event.relatedTarget;
            if (next instanceof Node && (buttonRef.current?.contains(next) || popRef.current?.contains(next))) return;
            if (!finePointer()) return;
            hideSoon();
          }}
          onClick={() => {
            if (finePointer()) {
              show();
              return;
            }
            if (open) hide();
            else show();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              hide();
            }
          }}
        >
          <bdi dir="ltr">+{preview.extra}</bdi>
          {countWord ? <span className="dk-child-more-word">{preview.extra === 1 ? countWordOne ?? countWord : countWord}</span> : null}
        </button>
      ) : null}
      {open ? createPortal(
        <div
          ref={popRef}
          id={listId}
          className={popClass}
          role="dialog"
          aria-modal="false"
          tabIndex={-1}
          data-ready={box ? 'true' : 'false'}
          data-side={box?.side ?? 'below'}
          dir={box?.dir}
          aria-label={listLabel}
          style={{
            top: box?.top ?? 0,
            left: box?.left ?? 0,
          }}
          onPointerEnter={() => {
            if (!finePointer()) return;
            hoverCount.current += 1;
            show();
          }}
          onPointerLeave={() => {
            if (!finePointer()) return;
            hoverCount.current = Math.max(0, hoverCount.current - 1);
            hideSoon();
          }}
          onMouseDown={(event) => event.preventDefault()}
        >
          <div className="dk-class-pop-body" style={{ maxHeight: box?.maxHeight ?? undefined }}>
            <p>{catalog ? listLabel : extraLabel}</p>
            <ul>
              {listed.map((item) => <li key={item.id} dir={isolate || catalog ? 'auto' : undefined}>{item.name}</li>)}
            </ul>
          </div>
        </div>,
        document.body,
      ) : null}
    </span>
  );
}
