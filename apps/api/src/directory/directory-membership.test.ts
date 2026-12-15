import { describe, expect, it } from 'vitest';
import { membershipStatusDecision } from './directory-membership.js';

describe('directory membership status', () => {
  it('leaves an explicit update unchanged when no new status is sent', () => {
    expect(membershipStatusDecision({ current: 'INVITED', requested: undefined, explicitUpdate: true })).toBeNull();
    expect(membershipStatusDecision({ current: 'ACTIVE', requested: 'ACTIVE', explicitUpdate: true })).toBeNull();
  });

  it('refuses to activate an invited account, including when a new link defaults to active', () => {
    expect(membershipStatusDecision({ current: 'INVITED', requested: 'ACTIVE', explicitUpdate: true })).toBe('INVITATION_PENDING');
    expect(membershipStatusDecision({ current: 'INVITED', requested: undefined, explicitUpdate: false })).toBe('INVITATION_PENDING');
  });

  it('applies an explicit inactive change and reactivates an inactive membership by default', () => {
    expect(membershipStatusDecision({ current: 'INVITED', requested: 'INACTIVE', explicitUpdate: true })).toBe('INACTIVE');
    expect(membershipStatusDecision({ current: 'ACTIVE', requested: 'INACTIVE', explicitUpdate: true })).toBe('INACTIVE');
    expect(membershipStatusDecision({ current: 'INACTIVE', requested: undefined, explicitUpdate: false })).toBe('ACTIVE');
    expect(membershipStatusDecision({ current: 'INACTIVE', requested: 'INACTIVE', explicitUpdate: false })).toBeNull();
  });
});
