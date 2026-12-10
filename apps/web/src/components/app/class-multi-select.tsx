'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { useDash } from './locale';
import { menuPlacement, type MenuBox } from './menu-placement';

type Option = { id: string; name: string; status: string };

export function ClassMultiSelect({
  labelId,
  options,
  value,
  onChange,
  disabled = false,
  loading = false,
}: {
  labelId?: string;
  options: Option[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const { text } = useDash();
  const listId = useId();
  const valueId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [box, setBox] = useState<MenuBox | null>(null);
  const choices = options.filter((option) => option.status === 'ACTIVE' || value.includes(option.id));
  const selected = value
    .map((id) => choices.find((option) => option.id === id) ?? options.find((option) => option.id === id))
    .filter((option): option is Option => Boolean(option));
  const visible = choices.filter((option) => option.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const summary = value.length > 0
    ? text.selectedClasses.replace('{count}', String(value.length))
    : loading ? text.loadingClasses : text.chooseClasses;

  useLayoutEffect(() => {
    if (!open) return;
    function place(): void {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const action = trigger.closest('.dk-dialog')?.querySelector<HTMLElement>('.dk-dialog-foot');
      const actionTop = action?.getBoundingClientRect().top;
      const floor = actionTop != null && actionTop > rect.bottom ? actionTop : undefined;
      setBox(menuPlacement(rect, { width: window.innerWidth, height: window.innerHeight }, 280, floor));
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, selected.length]);

  const activeId = visible[active]?.id;
  useEffect(() => {
    if (!open || !activeId) return;
    document.getElementById(`${listId}-${activeId}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, activeId, listId]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onPointer(event: PointerEvent): void {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  function toggle(id: string): void {
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  }

  function onKey(event: KeyboardEvent): void {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (visible.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % visible.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => (index - 1 + visible.length) % visible.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(visible.length - 1);
    } else if (event.key === 'Enter' && event.target === searchRef.current) {
      event.preventDefault();
      const option = visible[active];
      if (option) toggle(option.id);
    }
  }

  const menu = open && box ? (
    <div
      ref={menuRef}
      className="dk-multi-menu dk-multi-pop"
      style={{ top: box.top, left: box.left, width: box.width, maxHeight: box.maxHeight }}
      data-snapshot-ignore=""
      onKeyDown={onKey}
    >
      <input
        ref={searchRef}
        className="dk-field"
        value={query}
        placeholder={text.search}
        role="combobox"
        aria-label={text.search}
        aria-expanded="true"
        aria-autocomplete="list"
        aria-controls={listId}
        aria-activedescendant={visible[active] ? `${listId}-${visible[active].id}` : undefined}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
      />
      {loading && choices.length === 0 ? <p className="dk-muted">{text.loadingClasses}</p> : null}
      {!loading && choices.length === 0 ? <p className="dk-muted">{text.noClasses}</p> : null}
      {choices.length > 0 && visible.length === 0 ? <p className="dk-muted">{text.noClassMatch}</p> : null}
      <ul id={listId} className="dk-multi-list" role="listbox" aria-multiselectable="true">
        {visible.map((option, index) => {
          const picked = value.includes(option.id);
          return (
            <li key={option.id} role="presentation">
              <button
                id={`${listId}-${option.id}`}
                type="button"
                role="option"
                aria-selected={picked}
                data-active={index === active ? 'true' : 'false'}
                onMouseEnter={() => setActive(index)}
                onClick={() => toggle(option.id)}
              >
                <span className="dk-check" aria-hidden="true">{picked ? <Icon name="check" size={12} /> : null}</span>
                <span>{option.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  ) : null;

  return (
    <div className="dk-multi" ref={rootRef} onKeyDown={onKey}>
      <input type="hidden" value={value.join(',')} readOnly />
      {selected.length > 0 ? (
        <div className="dk-multi-selected">
          <ul className="dk-chips">
            {selected.map((option) => (
              <li key={option.id}>
                <span>{option.name}</span>
                <button type="button" aria-label={`${text.remove} ${option.name}`} disabled={disabled} onClick={() => toggle(option.id)}>
                  <Icon name="close" size={14} />
                </button>
              </li>
            ))}
          </ul>
          <button className="dk-text-btn" type="button" disabled={disabled} onClick={() => onChange([])}>{text.clearClasses}</button>
        </div>
      ) : null}
      <button
        ref={triggerRef}
        className="dk-multi-trigger"
        type="button"
        aria-labelledby={labelId ? `${labelId} ${valueId}` : valueId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => {
          setQuery('');
          setActive(0);
          setOpen((current) => !current);
        }}
      >
        <span id={valueId}>{summary}</span>
      </button>
      {menu && typeof document !== 'undefined' ? createPortal(menu, document.body) : null}
    </div>
  );
}
