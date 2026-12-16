import { describe, expect, it } from 'vitest';
import {
  authFailureKind,
  centerFieldIssues,
  centerMatchesSchema,
  compact,
  forgotFieldIssue,
  forgotMatchesSchema,
  loginFieldIssues,
  loginMatchesSchema,
  parentFieldIssues,
  parentMatchesSchema,
  resetFieldIssues,
  resetMatchesSchema,
  type CenterFields,
} from './auth-form';

const parent = {
  firstName: 'Salma',
  lastName: 'Bennani',
  email: 'parent@example.com',
  phone: '0612345678',
  password: 'correct-horse',
  confirmPassword: 'correct-horse',
};

const center: CenterFields = {
  centerName: 'Centre QA',
  centerEmail: 'school@example.com',
  centerPhone: '0522000000',
  city: 'Casablanca',
  addressLine: '12 rue des Écoles',
  firstName: 'Nadia',
  lastName: 'Alaoui',
  email: 'admin@example.com',
  phone: '',
  password: 'Correct-horse-1',
  confirmPassword: 'Correct-horse-1',
  acceptedTerms: true,
  turnstileToken: 'widget-token',
};

describe('authentication form rules', () => {
  it('requires an identifier and a password of 8 to 128 characters', () => {
    expect(loginFieldIssues('', '')).toEqual({ identifier: 'required', password: 'required' });
    expect(loginFieldIssues('ab', 'short')).toMatchObject({ identifier: 'short', password: 'password' });
    expect(loginFieldIssues('parent@example.com', '')).toMatchObject({ password: 'required' });
    expect(loginFieldIssues('parent@example.com', 'a'.repeat(129)).password).toBe('long');
    expect(loginFieldIssues('a@b', 'correct-horse').identifier).toBe('email');
    expect(loginFieldIssues('phone-number', 'correct-horse').identifier).toBe('phone');
    expect(loginFieldIssues('0612345678', 'correct-horse')).toEqual({});
    expect(loginMatchesSchema('parent@example.com', 'correct-horse')).toBe(true);
    expect(loginMatchesSchema('ab', 'short')).toBe(true);
  });

  it('matches the parent schema, including optional phone and confirmation', () => {
    expect(compact(parentFieldIssues({ ...parent, firstName: ' ', email: 'bad', phone: '123', password: 'short', confirmPassword: 'other' }))).toMatchObject({
      firstName: 'required',
      email: 'email',
      phone: 'phone',
      password: 'password',
      confirmPassword: 'password',
    });
    expect(parentFieldIssues({ ...parent, confirmPassword: 'correct-horses' }).confirmPassword).toBe('mismatch');
    expect(parentFieldIssues({ ...parent, phone: '' }).phone).toBeUndefined();
    expect(parentMatchesSchema(parent)).toBe(true);
    expect(parentMatchesSchema({ ...parent, email: 'bad' })).toBe(true);
  });

  it('blocks an invalid center step and accepts the backend payload', () => {
    const issues = centerFieldIssues({ ...center, centerName: ' ', centerEmail: 'bad', centerPhone: '12', city: 'C', addressLine: 'x'.repeat(181) });
    expect(issues.centerName).toBe('required');
    expect(issues.centerEmail).toBe('email');
    expect(issues.centerPhone).toBe('phone');
    expect(issues.city).toBe('short');
    expect(issues.addressLine).toBe('long');
    expect(centerMatchesSchema(center)).toBe(true);
    expect(centerMatchesSchema({ ...center, password: 'short', confirmPassword: 'short' })).toBe(true);
  });

  it('validates forgot and reset states against the shared schemas', () => {
    expect(forgotFieldIssue('')).toBe('required');
    expect(forgotFieldIssue('not-an-email')).toBe('email');
    expect(forgotFieldIssue('parent@example.com')).toBeUndefined();
    expect(forgotMatchesSchema('parent@example.com')).toBe(true);
    expect(forgotMatchesSchema('bad')).toBe(true);
    expect(resetFieldIssues({ token: 'short', password: '', confirmPassword: 'other' })).toMatchObject({ token: 'required', password: 'required' });
    expect(resetFieldIssues({ token: 'x'.repeat(20), password: 'correct-horse', confirmPassword: 'other-horse' }).confirmPassword).toBe('mismatch');
    expect(resetMatchesSchema({ token: 'x'.repeat(20), password: 'correct-horse', confirmPassword: 'correct-horse' })).toBe(true);
  });

  it('maps account restrictions without treating an unknown failure as a credential error', () => {
    expect(authFailureKind(Object.assign(new Error('Identifiants incorrects.'), { code: 'INVALID_CREDENTIALS' }))).toBe('credentials');
    expect(authFailureKind(Object.assign(new Error('disabled'), { code: 'ACCOUNT_DISABLED' }))).toBe('disabled');
    expect(authFailureKind(Object.assign(new Error('pending'), { code: 'CENTER_PENDING' }))).toBe('pending');
    expect(authFailureKind(Object.assign(new Error('rejected'), { code: 'CENTER_REJECTED' }))).toBe('rejected');
    expect(authFailureKind(Object.assign(new Error('suspended'), { code: 'CENTER_SUSPENDED' }))).toBe('suspended');
    expect(authFailureKind(Object.assign(new Error('used'), { code: 'EMAIL_IN_USE' }))).toBe('email-in-use');
    expect(authFailureKind(Object.assign(new Error('token'), { code: 'INVALID_RESET_TOKEN' }))).toBe('reset');
    expect(authFailureKind(Object.assign(new Error('stack trace'), { code: 'INTERNAL' }))).toBe('failed');
    expect(authFailureKind(Object.assign(new Error('timed out'), { name: 'TimeoutError' }))).toBe('timeout');
  });
});
