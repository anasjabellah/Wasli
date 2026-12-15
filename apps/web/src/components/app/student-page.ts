export const studentPageSizes = [10, 20, 50] as const;
export type StudentPageSize = (typeof studentPageSizes)[number];

export type StudentWindow = {
  page: number;
  pages: number;
  pageSize: StudentPageSize;
  total: number;
  start: number;
  end: number;
  from: number;
  to: number;
};

export function studentCensus(students: { status: string; classes: readonly unknown[] }[]): {
  total: number;
  active: number;
  inactive: number;
  unassigned: number;
} {
  return {
    total: students.length,
    active: students.filter((student) => student.status === 'ACTIVE').length,
    inactive: students.filter((student) => student.status === 'INACTIVE').length,
    unassigned: students.filter((student) => student.classes.length === 0).length,
  };
}

export function classPreview<T>(classes: readonly T[], limit = 2): { shown: T[]; extra: number } {
  const cap = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 2;
  const shown = classes.slice(0, cap);
  return { shown, extra: Math.max(0, classes.length - shown.length) };
}

export type PopoverAnchor = { top: number; right: number; bottom: number; left: number };

export function placePopover(input: {
  anchor: PopoverAnchor;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  dir: 'ltr' | 'rtl';
  margin?: number;
  gap?: number;
  minTop?: number;
}): { top: number; left: number; maxHeight: number; side: 'above' | 'below' } {
  const margin = input.margin ?? 8;
  const gap = input.gap ?? 8;
  const minTop = Math.max(margin, input.minTop ?? margin);
  const width = Math.max(0, Math.min(input.width, Math.max(0, input.viewportWidth - margin * 2)));
  const height = Math.max(0, input.height);
  const belowRoom = input.viewportHeight - input.anchor.bottom - margin - gap;
  const aboveRoom = input.anchor.top - minTop - gap;
  const ceiling = Math.max(0, input.viewportHeight - margin - minTop);
  const fitsBelow = height <= belowRoom;
  const fitsAbove = height <= aboveRoom;
  const side: 'above' | 'below' = fitsBelow || (!fitsAbove && belowRoom >= aboveRoom) ? 'below' : 'above';
  const room = Math.max(0, side === 'below' ? belowRoom : aboveRoom);
  const maxHeight = Math.min(height, room, ceiling);
  let top = side === 'below' ? input.anchor.bottom + gap : input.anchor.top - gap - maxHeight;
  const lowest = Math.max(minTop, input.viewportHeight - maxHeight - margin);
  top = Math.min(Math.max(top, minTop), lowest);
  const preferred = input.dir === 'rtl' ? input.anchor.right - width : input.anchor.left;
  const maxLeft = Math.max(margin, input.viewportWidth - width - margin);
  const left = Math.min(Math.max(preferred, margin), maxLeft);
  return { top, left, maxHeight, side };
}

export function studentWindow(total: number, page: number, pageSize: number): StudentWindow {
  const size: StudentPageSize = pageSize === 20 || pageSize === 50 ? pageSize : 10;
  const safeTotal = Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0;
  const pages = Math.max(1, Math.ceil(safeTotal / size));
  const requested = Number.isFinite(page) ? Math.trunc(page) : 1;
  const current = Math.min(Math.max(1, requested), pages);
  const start = safeTotal === 0 ? 0 : (current - 1) * size;
  const end = Math.min(start + size, safeTotal);
  return {
    page: current,
    pages,
    pageSize: size,
    total: safeTotal,
    start,
    end,
    from: safeTotal === 0 ? 0 : start + 1,
    to: end,
  };
}
