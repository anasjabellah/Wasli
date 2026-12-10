import { describe, expect, it } from 'vitest';
import { apiContentSecurityPolicy, exposeApiDocs } from './http-security.js';

describe('API HTTP security', () => {
  it('exposes Swagger in development and test only', () => {
    expect(exposeApiDocs('development')).toBe(true);
    expect(exposeApiDocs('test')).toBe(true);
    expect(exposeApiDocs(undefined)).toBe(true);
    expect(exposeApiDocs('production')).toBe(false);
  });

  it('uses a strict content security policy without inline script exceptions', () => {
    const policy = apiContentSecurityPolicy();
    expect(policy.directives.defaultSrc).toEqual(["'none'"]);
    expect(JSON.stringify(policy)).not.toContain('unsafe-inline');
    expect(JSON.stringify(policy)).not.toContain('unsafe-eval');
  });
});
