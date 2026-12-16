import { describe, expect, it } from 'vitest';
import { passwordRejection, passwordStrength, POLICY_VERSION } from './password-policy.js';

describe('password policy', () => {
  it('rejects short, common, and single-class passwords', () => {
    expect(POLICY_VERSION).toBe('2026-12-15');
    expect(passwordRejection('short')).toBe('length');
    expect(passwordRejection('password1')).toBe('common');
    expect(passwordRejection('correct-horse')).toBe('weak');
    expect(passwordRejection('Correct-horse-1', 'horse@example.com')).toBe('common');
    expect(passwordRejection('Correct-horse-1', 'sara@example.com')).toBeNull();
  });

  it('rates a long mixed password as strong', () => {
    expect(passwordStrength('password1')).toBe('weak');
    expect(passwordStrength('Correct1')).toBe('medium');
    expect(passwordStrength('Correct-horse-1')).toBe('strong');
  });
});
