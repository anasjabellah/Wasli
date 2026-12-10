import { describe, expect, it } from 'vitest';
import { isDuplicateToast, toastKey } from './toast';

describe('toast identity', () => {
  it('treats the same tone, title, and description as one notification', () => {
    const key = toastKey('success', 'Enregistré avec succès.');
    const items = [{ key, leaving: false }];
    expect(isDuplicateToast(items, key)).toBe(true);
    expect(isDuplicateToast(items, toastKey('error', 'Enregistré avec succès.'))).toBe(false);
    expect(isDuplicateToast(items, toastKey('success', 'Enregistré avec succès.', 'Détail'))).toBe(false);
  });

  it('allows the same message again after the previous toast has started leaving', () => {
    const key = toastKey('error', 'Impossible d’enregistrer les modifications.', 'Conflit');
    expect(isDuplicateToast([{ key, leaving: true }], key)).toBe(false);
  });
});
