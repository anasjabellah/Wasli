export type MenuBox = { top: number; left: number; width: number; maxHeight: number };

/** Place a fixed menu under the trigger, or above it when the space below is smaller. */
export function menuPlacement(
  rect: { top: number; bottom: number; left: number; width: number },
  viewport: { width: number; height: number },
  preferred = 280,
  floor?: number,
  contentHeight?: number,
  dir: 'ltr' | 'rtl' = 'ltr',
): MenuBox {
  const gap = 6;
  const margin = 12;
  const width = Math.min(Math.max(rect.width, 180), Math.max(180, viewport.width - margin * 2));
  const preferredLeft = dir === 'rtl' ? rect.left + rect.width - width : rect.left;
  const left = Math.min(Math.max(preferredLeft, margin), Math.max(margin, viewport.width - width - margin));
  const limit = floor == null ? viewport.height : Math.min(viewport.height, floor);
  const below = limit - rect.bottom - gap - margin;
  const above = rect.top - gap - margin;
  if (contentHeight == null) {
    const openBelow = below >= 160 || below >= above;
    const room = Math.max(0, openBelow ? below : above);
    const maxHeight = Math.min(preferred, Math.max(96, room));
    const top = openBelow
      ? rect.bottom + gap
      : Math.max(margin, rect.top - gap - maxHeight);
    return { top, left, width, maxHeight };
  }
  const wanted = Math.max(0, contentHeight);
  const fitsBelow = wanted <= below;
  const fitsAbove = wanted <= above;
  const openBelow = fitsBelow || (!fitsAbove && below >= above);
  const room = Math.max(0, openBelow ? below : above);
  const maxHeight = Math.min(wanted, room, preferred);
  const top = openBelow
    ? rect.bottom + gap
    : Math.max(margin, rect.top - gap - maxHeight);
  return { top, left, width, maxHeight };
}

export function placeAnchoredMenu(trigger: HTMLElement, menu: HTMLElement, preferred: number, dir: 'ltr' | 'rtl'): MenuBox {
  const rect = trigger.getBoundingClientRect();
  const width = Math.min(Math.max(rect.width, 180), Math.max(180, window.innerWidth - 24));
  const action = trigger.closest('.dk-dialog')?.querySelector<HTMLElement>('.dk-dialog-foot');
  const actionTop = action?.getBoundingClientRect().top;
  const floor = actionTop != null && actionTop > rect.bottom ? actionTop : undefined;
  const previousMax = menu.style.maxHeight;
  menu.style.width = `${width}px`;
  menu.style.maxHeight = 'none';
  const height = menu.offsetHeight;
  menu.style.maxHeight = previousMax;
  return menuPlacement(
    { top: rect.top, bottom: rect.bottom, left: rect.left, width: rect.width },
    { width: window.innerWidth, height: window.innerHeight },
    preferred,
    floor,
    height,
    dir,
  );
}

export function revealMenuOption(option: HTMLElement | null): void {
  const scroller = option?.closest('.dk-multi-scroll');
  if (!option || !(scroller instanceof HTMLElement)) return;
  const optionRect = option.getBoundingClientRect();
  const scrollRect = scroller.getBoundingClientRect();
  if (optionRect.top < scrollRect.top) scroller.scrollTop -= scrollRect.top - optionRect.top;
  else if (optionRect.bottom > scrollRect.bottom) scroller.scrollTop += optionRect.bottom - scrollRect.bottom;
}
