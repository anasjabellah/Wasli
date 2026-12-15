import { describe, expect, it } from 'vitest';
import { classPreview, placePopover, studentCensus, studentWindow } from './student-page';

describe('student directory pages', () => {
  it('handles an empty directory without inventing pages', () => {
    expect(studentWindow(0, 1, 10)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0, start: 0, end: 0, total: 0 });
  });

  it('keeps a single student on the first page', () => {
    expect(studentWindow(1, 1, 10)).toMatchObject({ page: 1, pages: 1, from: 1, to: 1, pageSize: 10 });
  });

  it('fills one page of ten and opens a second page for the next student', () => {
    expect(studentWindow(10, 1, 10)).toMatchObject({ page: 1, pages: 1, from: 1, to: 10 });
    expect(studentWindow(11, 1, 10)).toMatchObject({ pages: 2, from: 1, to: 10, start: 0, end: 10 });
    expect(studentWindow(11, 2, 10)).toMatchObject({ page: 2, from: 11, to: 11, start: 10, end: 11 });
  });

  it('shows a short last page and clamps a page that no longer exists', () => {
    expect(studentWindow(47, 5, 10)).toMatchObject({ page: 5, pages: 5, from: 41, to: 47 });
    expect(studentWindow(25, 3, 10)).toMatchObject({ page: 3, pages: 3, from: 21, to: 25 });
    expect(studentWindow(10, 3, 10).page).toBe(1);
    expect(studentWindow(47, 0, 10).page).toBe(1);
  });

  it('counts only the students the directory actually returned', () => {
    const census = studentCensus([
      { status: 'ACTIVE', classes: [{ id: 'a' }] },
      { status: 'ACTIVE', classes: [] },
      { status: 'INACTIVE', classes: [] },
      { status: 'INACTIVE', classes: [{ id: 'b' }] },
    ]);
    expect(census).toEqual({ total: 4, active: 2, inactive: 2, unassigned: 2 });
  });

  it('shows two class badges and counts the rest', () => {
    expect(classPreview(['Arabe', 'Français', 'Sciences', 'Sport'])).toEqual({
      shown: ['Arabe', 'Français'],
      extra: 2,
    });
    expect(classPreview(['Arabe'])).toEqual({ shown: ['Arabe'], extra: 0 });
    expect(classPreview([])).toEqual({ shown: [], extra: 0 });
  });

  it('anchors the class popover to the trigger and flips using its real height', () => {
    const viewport = { viewportWidth: 1440, viewportHeight: 900, dir: 'ltr' as const };
    const below = placePopover({
      ...viewport,
      anchor: { top: 200, right: 136, bottom: 228, left: 100 },
      width: 320,
      height: 130,
    });
    expect(below).toMatchObject({ side: 'below', top: 236, left: 100, maxHeight: 130 });

    const above = placePopover({
      ...viewport,
      anchor: { top: 820, right: 136, bottom: 848, left: 100 },
      width: 320,
      height: 80,
    });
    expect(above).toMatchObject({ side: 'above', top: 732, left: 100, maxHeight: 80 });

    const edge = placePopover({
      ...viewport,
      anchor: { top: 200, right: 1430, bottom: 228, left: 1400 },
      width: 320,
      height: 130,
    });
    expect(edge.left).toBe(1112);
    expect(edge.left + 320).toBeLessThanOrEqual(1432);

    const rtl = placePopover({
      ...viewport,
      dir: 'rtl',
      anchor: { top: 200, right: 46, bottom: 228, left: 10 },
      width: 320,
      height: 130,
    });
    expect(rtl.left).toBe(8);

    const underBar = placePopover({
      ...viewport,
      minTop: 80,
      anchor: { top: 100, right: 136, bottom: 128, left: 100 },
      width: 280,
      height: 200,
    });
    expect(underBar.side).toBe('below');
    expect(underBar.top).toBeGreaterThanOrEqual(80);
  });

  it('respects page sizes of 20 and 50', () => {
    expect(studentWindow(47, 2, 20)).toMatchObject({ page: 2, pages: 3, pageSize: 20, from: 21, to: 40 });
    expect(studentWindow(47, 2, 50)).toMatchObject({ page: 1, pages: 1, pageSize: 50, from: 1, to: 47 });
    expect(studentWindow(47, 1, 15).pageSize).toBe(10);
  });
});
