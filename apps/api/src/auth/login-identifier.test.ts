import { describe, expect, it } from 'vitest';
import { loginIdentifier } from './login-identifier.js';

describe('login identifier', () => {
  it('accepts an email and a phone with spaces, and rejects an empty value', () => {
    expect(loginIdentifier('  Parent@Example.com ')).toEqual({ kind: 'email', email: 'parent@example.com' });
    expect(loginIdentifier('+212 (600) 00-09-99')).toEqual({ kind: 'phone', phone: '+212600000999' });
    expect(loginIdentifier('  +212600000999  ')).toEqual({ kind: 'phone', phone: '+212600000999' });
    expect(loginIdentifier('ab')).toBeNull();
    expect(loginIdentifier('   ')).toBeNull();
  });
});
