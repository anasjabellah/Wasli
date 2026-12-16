import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('web public environment', () => {
  it('does not place the Turnstile secret in the Next config or client bundle', () => {
    const config = readFileSync(new URL('../../next.config.ts', import.meta.url), 'utf8');
    const field = readFileSync(new URL('../components/auth/turnstile-field.tsx', import.meta.url), 'utf8');
    expect(config).not.toContain('TURNSTILE_SECRET');
    expect(field).not.toContain('TURNSTILE_SECRET');
    expect(field).toContain('NEXT_PUBLIC_TURNSTILE_SITE_KEY');
  });
});
