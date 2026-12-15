'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { useDash } from './locale';
import { placeAnchoredMenu, revealMenuOption, type MenuBox } from './menu-placement';

export type StudentFilterOption = { id: string; name: string; detail: string };

export function StudentFilter({
  label,
  allLabel,
  emptyLabel,
  value,
  options,
  onChange,
}: {
  label: string;
  allLabel: string;
  emptyLabel: string;
  value: string;
  options: StudentFilterOption[];
  onChange: (id: string) => void;
}) {
  const { text } = useDash();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<MenuBox | null>(null);
  const needle = query.trim().toLocaleLowerCase();
  const matches = options.filter((option) => !needle || `${option.name} ${option.detail}`.toLocaleLowerCase().includes(needle));
  const choices = needle ? matches : [{ id: '', name: allLabel, detail: '' }, ...matches];
  const selected = options.find((option) => option.id === value);
  const selectedLabel = value ? (selected?.name ?? allLabel) : allLabel;

  useLayoutEffect(() => {
    if (!open) return;
    function place(event?: Event): void {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      if (event?.target instanceof Node && menu.contains(event.target)) return;
      const next = placeAnchoredMenu(trigger, menu, 360, text.dir);
      setBox((current) => (
        current
        && current.top === next.top
        && current.left === next.left
        && current.width === next.width
        && current.maxHeight === next.maxHeight
          ? current
          : next
      ));
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, choices.length, query, text.dir]);

  const activeId = choices[active]?.id;
  useEffect(() => {
    if (!open || activeId === undefined) return;
    revealMenuOption(document.getElementById(`${listId}-${activeId || 'all'}`));
  }, [open, activeId, listId]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus({ preventScroll: true });
    function onPointer(event: PointerEvent): void {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onEscape(event: globalThis.KeyboardEvent): void {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onEscape, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onEscape, true);
    };
  }, [open]);

  function choose(id: string): void {
    onChange(id);
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus({ preventScroll: true });
  }

  function onKey(event: KeyboardEvent): void {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
      return;
    }
    if (choices.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % choices.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index - 1 + choices.length) % choices.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(choices.length - 1);
    } else if (event.key === 'Enter' && event.target === searchRef.current) {
      event.preventDefault();
      const option = choices[active];
      if (option) choose(option.id);
    }
  }

  const menu = open ? (
    <div
      ref={menuRef}
      className="dk-multi-menu dk-multi-pop dk-student-menu"
      dir={text.dir}
      data-ready={box ? 'true' : 'false'}
      style={{ top: box?.top ?? 0, left: box?.left ?? 0, width: box?.width, maxHeight: box?.maxHeight }}
      onKeyDown={onKey}
    >
      <input
        ref={searchRef}
        className="dk-select-search"
        value={query}
        placeholder={text.search}
        autoComplete="off"
        role="combobox"
        aria-label={label}
        aria-expanded="true"
        aria-autocomplete="list"
        aria-controls={listId}
        aria-activedescendant={choices[active] ? `${listId}-${choices[active].id || 'all'}` : undefined}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
      />
      <div className="dk-multi-scroll">
        {choices.length === 0 ? <p className="dk-muted">{emptyLabel}</p> : null}
        <ul id={listId} className="dk-multi-list" role="listbox" aria-label={label}>
          {choices.map((option, index) => {
            const picked = option.id === value;
            return (
              <li key={option.id || 'all'} role="presentation">
                <button
                  id={`${listId}-${option.id || 'all'}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  className="dk-level-option"
                  aria-selected={picked}
                  data-active={index === active ? 'true' : 'false'}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option.id)}
                >
                  <span className="dk-student-option">
                    <bdi>{option.name}</bdi>
                    {option.detail ? <small><bdi>{option.detail}</bdi></small> : null}
                  </span>
                  <span className="dk-option-check" aria-hidden="true">{picked ? <Icon name="check" size={16} /> : null}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  ) : null;

  return (
    <div className="dk-multi dk-student-filter" ref={rootRef} onKeyDown={onKey}>
      <button
        ref={triggerRef}
        className="dk-multi-trigger dk-level-trigger"
        type="button"
        data-placeholder={value ? 'false' : 'true'}
        aria-label={`${label}: ${selectedLabel}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title={selectedLabel}
        onKeyDown={(event) => {
          if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
          event.preventDefault();
          setQuery('');
          setOpen(true);
        }}
        onClick={() => {
          if (open) {
            setOpen(false);
            return;
          }
          const index = [{ id: '' }, ...options].findIndex((option) => option.id === value);
          setQuery('');
          setActive(index >= 0 ? index : 0);
          setOpen(true);
        }}
      >
        <span><bdi>{selectedLabel}</bdi></span>
      </button>
      {menu && typeof document !== 'undefined' ? createPortal(menu, document.body) : null}
    </div>
  );
}
