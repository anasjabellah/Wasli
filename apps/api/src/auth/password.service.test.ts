import { afterEach, describe, expect, it } from 'vitest';
import { PasswordService } from './password.service.js';

const password = 'Correct-horse-1';

function captureConsole(): { text: () => string; restore: () => void } {
  const calls: string[] = [];
  const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
  const originals = methods.map((method) => console[method]);
  for (const method of methods) {
    console[method] = (...args: unknown[]) => {
      calls.push(args.map((arg) => String(arg)).join(' '));
    };
  }
  return {
    text: () => calls.join('\n'),
    restore: () => {
      methods.forEach((method, index) => {
        console[method] = originals[index] as (typeof console)[typeof method];
      });
    },
  };
}

describe('password hashing', () => {
  const passwords = new PasswordService();
  let seen = captureConsole();

  afterEach(() => {
    seen.restore();
    seen = captureConsole();
  });

  it('hashes with argon2id and the existing cost parameters', async () => {
    const hash = await passwords.hash(password);
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).toContain('m=19456,t=2,p=1');
    expect(hash).not.toContain(password);
    expect(seen.text()).not.toContain(password);
  });

  it('accepts the original password and rejects a different one', async () => {
    const hash = await passwords.hash(password);
    await expect(passwords.verify(hash, password)).resolves.toBe(true);
    await expect(passwords.verify(hash, 'Wrong-horse-2')).resolves.toBe(false);
    expect(seen.text()).not.toContain(password);
    expect(seen.text()).not.toContain('Wrong-horse-2');
  });

  it('rejects a malformed stored hash without throwing', async () => {
    await expect(passwords.verify('not-a-hash', password)).resolves.toBe(false);
    await expect(passwords.verify('', password)).resolves.toBe(false);
    await expect(passwords.verify('$argon2id$not-complete', password)).resolves.toBe(false);
    expect(seen.text()).not.toContain(password);
  });
});
