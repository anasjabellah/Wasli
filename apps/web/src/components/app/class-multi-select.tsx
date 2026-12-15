'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { useDash } from './locale';
import { placeAnchoredMenu, revealMenuOption, type MenuBox } from './menu-placement';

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
  const summary = value.length === 0
    ? (loading ? text.loadingClasses : text.chooseClasses)
    : value.length === 1
      ? text.selectedClassOne
      : text.selectedClasses.replaceAll('{count}', String(value.length));
  const visibleIds = visible.map((option) => option.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => value.includes(id));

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
  }, [open, query, visible.length, selected.length, text.dir]);

  const activeId = visible[active]?.id;
  useEffect(() => {
    if (!open || !activeId) return;
    revealMenuOption(document.getElementById(`${listId}-${activeId}`));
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

  function toggle(id: string): void {
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  }

  function selectVisible(): void {
    const extras = visibleIds.filter((id) => !value.includes(id));
    if (extras.length === 0) return;
    onChange([...value, ...extras]);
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

  const menu = open ? (
    <div
      ref={menuRef}
      className="dk-multi-menu dk-multi-pop"
      dir={text.dir}
      data-ready={box ? 'true' : 'false'}
      style={{ top: box?.top ?? 0, left: box?.left ?? 0, width: box?.width, maxHeight: box?.maxHeight }}
      data-snapshot-ignore=""
      onKeyDown={onKey}
    >
      <input
        ref={searchRef}
        className="dk-select-search"
        value={query}
        placeholder={text.search}
        autoComplete="off"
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
      <div className="dk-multi-actions">
        <button className="dk-text-btn" type="button" disabled={disabled || visible.length === 0 || allVisibleSelected} onClick={selectVisible}>{text.selectAll}</button>
        <button className="dk-text-btn" type="button" disabled={disabled || value.length === 0} onClick={() => onChange([])}>{text.clearClasses}</button>
      </div>
      <div className="dk-multi-scroll">
        {loading && choices.length === 0 ? <p className="dk-muted">{text.loadingClasses}</p> : null}
        {!loading && choices.length === 0 ? <p className="dk-muted">{text.noClasses}</p> : null}
        {choices.length > 0 && visible.length === 0 ? <p className="dk-muted">{text.noClassMatch}</p> : null}
        <ul id={listId} className="dk-multi-list" role="listbox" aria-multiselectable="true" aria-labelledby={labelId}>
          {visible.map((option, index) => {
            const picked = value.includes(option.id);
            return (
              <li key={option.id} role="presentation">
                <button
                  id={`${listId}-${option.id}`}
                  type="button"
                  role="option"
                  tabIndex={-1}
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
        onKeyDown={(event) => {
          if (open || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
          event.preventDefault();
          setQuery('');
          setOpen(true);
        }}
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
