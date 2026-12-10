import { describe, expect, it } from 'vitest';
import { controlValue, createDismissStack, escapeAction, formSnapshot } from './dialog-dismiss';

describe('form dialog dismissal', () => {
  it('treats an untouched form as safe to close with Escape', () => {
    const baseline = formSnapshot(['', '16:00', '0']);
    expect(escapeAction(baseline, baseline)).toBe('close');
  });

  it('asks before Escape discards a changed field, and allows Escape again once the field is restored', () => {
    const baseline = formSnapshot([
      controlValue({ type: 'text', value: 'Sara', checked: false }),
      controlValue({ type: 'checkbox', value: 'on', checked: true }),
      controlValue({ type: 'select-one', value: 'MONDAY', checked: false }),
    ]);
    const edited = formSnapshot([
      controlValue({ type: 'text', value: 'Sara A', checked: false }),
      controlValue({ type: 'checkbox', value: 'on', checked: false }),
      controlValue({ type: 'select-one', value: 'TUESDAY', checked: false }),
    ]);
    expect(escapeAction(baseline, edited)).toBe('confirm');
    expect(escapeAction(baseline, baseline)).toBe('close');
  });

  it('lets only the top dialog handle Escape', () => {
    const stack = createDismissStack();
    const calls: string[] = [];
    const form = { onEscape: () => calls.push('form') };
    const confirm = { onEscape: () => calls.push('confirm') };
    const closeForm = stack.mount(form);
    const closeConfirm = stack.mount(confirm);
    stack.top()?.onEscape();
    closeConfirm();
    stack.top()?.onEscape();
    closeForm();
    expect(calls).toEqual(['confirm', 'form']);
    expect(stack.depth()).toBe(0);
  });
});
