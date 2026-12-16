import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from './csp';

const nonce = 'noncevalue123';

describe('document content security policy', () => {
  it('uses a per-request nonce and keeps the production script policy strict', () => {
    const policy = contentSecurityPolicy({
      nonce,
      development: false,
      apiOrigin: 'https://api.wasli.example',
      https: true,
    });
    expect(policy).toContain(`'nonce-${nonce}'`);
    expect(policy).toContain("connect-src 'self' https://api.wasli.example https://accounts.google.com https://challenges.cloudflare.com");
    expect(policy).toContain('frame-src https://accounts.google.com https://challenges.cloudflare.com');
    expect(policy).toContain("style-src 'self' 'nonce-noncevalue123' https://accounts.google.com");
    expect(policy).toContain("style-src-attr 'unsafe-inline'");
    expect(policy).toContain('upgrade-insecure-requests');
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(policy.split(';').find((part) => part.trim().startsWith('script-src'))).not.toContain("'unsafe-inline'");
  });

  it('allows the local API and development compilation without weakening production', () => {
    const policy = contentSecurityPolicy({
      nonce,
      development: true,
      apiOrigin: 'http://localhost:3001',
      https: false,
    });
    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain('http://localhost:3001');
    expect(policy).not.toContain('upgrade-insecure-requests');
  });
});
