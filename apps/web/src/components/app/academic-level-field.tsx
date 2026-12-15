'use client';

import { ACADEMIC_STAGES, type AcademicLevel } from '@wasli/validation';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { academicLevelGroups, academicLevelLabel, academicLevelText, academicStageLabel, matchesLevelQuery } from './academic-level';
import type { DashLocale } from './copy';
import { Icon } from './icons';
import { useDash } from './locale';
import { placeAnchoredMenu, revealMenuOption, type MenuBox } from './menu-placement';

export function AcademicLevelOptions({ locale, emptyLabel }: { locale: DashLocale; emptyLabel?: string }) {
  return (
    <>
      {emptyLabel !== undefined ? <option value="">{emptyLabel}</option> : null}
      {ACADEMIC_STAGES.map((stage) => (
        <optgroup key={stage.id} label={academicStageLabel(stage.id, locale)}>
          {stage.levels.map((level: AcademicLevel) => (
            <option key={level} value={level}>{academicLevelLabel(level, locale)}</option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

export function AcademicLevelSelect({
  labelId,
  value,
  onChange,
  disabled = false,
}: {
  labelId?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { locale, text } = useDash();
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
  const groups = academicLevelGroups(locale, query);
  const showUnset = matchesLevelQuery(query, text.academicLevelUnset);
  const choices = [
    ...(showUnset ? [{ id: '', label: text.academicLevelUnset }] : []),
    ...groups.flatMap((group) => group.levels),
  ];
  const selectedLabel = academicLevelText(value, locale) ?? (value || text.academicLevelUnset);
  const placeholder = !academicLevelText(value, locale);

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
  }, [open, groups.length, query, text.dir]);

  const activeId = choices[active]?.id;
  useEffect(() => {
    if (!open || activeId === undefined) return;
    revealMenuOption(document.getElementById(`${listId}-${activeId || 'unset'}`));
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

  function optionButton(option: { id: string; label: string }, index: number) {
    const picked = option.id === value;
    const optionId = `${listId}-${option.id || 'unset'}`;
    return (
      <li key={option.id || 'unset'} role="presentation">
        <button
          id={optionId}
          type="button"
          role="option"
          tabIndex={-1}
          className="dk-level-option"
          aria-selected={picked}
          data-active={index === active ? 'true' : 'false'}
          onMouseEnter={() => setActive(index)}
          onClick={() => choose(option.id)}
        >
          <span>{option.label}</span>
          <span className="dk-option-check" aria-hidden="true">{picked ? <Icon name="check" size={16} /> : null}</span>
        </button>
      </li>
    );
  }

  let cursor = showUnset ? 1 : 0;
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
        aria-activedescendant={choices[active] ? `${listId}-${choices[active].id || 'unset'}` : undefined}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
      />
      <div className="dk-multi-scroll">
        {choices.length === 0 ? <p className="dk-muted">{text.noLevelMatch}</p> : null}
        <ul id={listId} className="dk-multi-list" role="listbox" aria-labelledby={labelId}>
          {showUnset && choices[0] ? optionButton(choices[0], 0) : null}
          {groups.map((group) => {
            const start = cursor;
            cursor += group.levels.length;
            return (
              <li key={group.id} role="presentation">
                <div className="dk-multi-group">{group.label}</div>
                <ul role="group" aria-label={group.label}>
                  {group.levels.map((level, index) => optionButton(level, start + index))}
                </ul>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  ) : null;

  return (
    <div className="dk-multi" ref={rootRef} onKeyDown={onKey}>
      <input type="hidden" value={value} readOnly />
      <button
        ref={triggerRef}
        className="dk-multi-trigger dk-level-trigger"
        type="button"
        data-placeholder={placeholder ? 'true' : 'false'}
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
          if (open) {
            setOpen(false);
            return;
          }
          const full = [
            { id: '' },
            ...academicLevelGroups(locale, '').flatMap((group) => group.levels),
          ];
          setQuery('');
          const index = full.findIndex((option) => option.id === value);
          setActive(index >= 0 ? index : 0);
          setOpen(true);
        }}
      >
        <span id={valueId} title={selectedLabel}>{selectedLabel}</span>
      </button>
      {menu && typeof document !== 'undefined' ? createPortal(menu, document.body) : null}
    </div>
  );
}
