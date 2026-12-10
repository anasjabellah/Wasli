import { describe, expect, it } from 'vitest';
import { menuPlacement } from './menu-placement';

describe('class menu placement', () => {
  it('opens downward when there is room below the trigger', () => {
    const box = menuPlacement({ top: 120, bottom: 168, left: 40, width: 320 }, { width: 1280, height: 800 });
    expect(box.top).toBe(174);
    expect(box.left).toBe(40);
    expect(box.width).toBe(320);
    expect(box.maxHeight).toBe(280);
  });

  it('opens upward when the trigger is near the bottom of the viewport', () => {
    const box = menuPlacement({ top: 700, bottom: 748, left: 40, width: 320 }, { width: 1280, height: 800 });
    expect(box.top).toBeLessThan(700);
    expect(box.top + box.maxHeight).toBeLessThanOrEqual(700);
    expect(box.maxHeight).toBeGreaterThanOrEqual(96);
  });

  it('opens upward when a control below the trigger leaves little room', () => {
    const box = menuPlacement({ top: 452, bottom: 500, left: 40, width: 320 }, { width: 1280, height: 800 }, 280, 540);
    expect(box.top).toBeLessThan(452);
    expect(box.top + box.maxHeight).toBeLessThanOrEqual(452);
  });

  it('keeps the menu inside a narrow viewport', () => {
    const box = menuPlacement({ top: 40, bottom: 88, left: 300, width: 320 }, { width: 360, height: 700 });
    expect(box.left).toBeGreaterThanOrEqual(12);
    expect(box.left + box.width).toBeLessThanOrEqual(348);
  });
});
