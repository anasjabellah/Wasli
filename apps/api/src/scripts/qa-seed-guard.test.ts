import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { assertQaSeedEnvironment, openQaSeedClients } from './qa-seed-guard.js';

const qaUrl = 'postgresql://wasli:wasli@127.0.0.1:55432/wasli_qa';

describe('QA seed guard', () => {
  it('rejects staging, production, and a production Node environment before creating a client', () => {
    const create = vi.fn();
    const urls = { DATABASE_URL: qaUrl, APP_DATABASE_URL: qaUrl };
    expect(() => openQaSeedClients({ APP_ENV: 'staging', NODE_ENV: 'production', ...urls }, create)).toThrow(/staging or production/);
    expect(() => openQaSeedClients({ APP_ENV: 'production', NODE_ENV: 'production', ...urls }, create)).toThrow(/staging or production/);
    expect(() => openQaSeedClients({ NODE_ENV: 'production', ...urls }, create)).toThrow(/staging or production/);
    expect(() => assertQaSeedEnvironment({ APP_ENV: 'development', NODE_ENV: 'production' })).toThrow(/staging or production/);
    expect(() => assertQaSeedEnvironment({ APP_ENV: 'staging', NODE_ENV: 'development' })).toThrow(/staging or production/);
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a missing or inconsistent environment even when the database name is wasli_qa', () => {
    const create = vi.fn();
    expect(() => openQaSeedClients({ DATABASE_URL: qaUrl, APP_DATABASE_URL: qaUrl }, create)).toThrow(/staging or production/);
    expect(() => assertQaSeedEnvironment({ APP_ENV: 'development', NODE_ENV: 'test' })).toThrow(/staging or production/);
    expect(() => assertQaSeedEnvironment({ APP_ENV: 'test', NODE_ENV: 'development' })).toThrow(/staging or production/);
    expect(() => assertQaSeedEnvironment({ NODE_ENV: 'development' })).toThrow(/staging or production/);
    expect(create).not.toHaveBeenCalled();
  });

  it('accepts an explicit development or test environment without creating a client', () => {
    expect(() => assertQaSeedEnvironment({ APP_ENV: 'development', NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertQaSeedEnvironment({ APP_ENV: 'test', NODE_ENV: 'test' })).not.toThrow();
  });

  it('checks the shell environment before the QA script opens Prisma', () => {
    const source = readFileSync(new URL('./seed-qa-synthetic.ts', import.meta.url), 'utf8');
    const shellCheck = source.indexOf('assertQaSeedEnvironment(shell)');
    const open = source.indexOf('openQaSeedClients(process.env');
    expect(shellCheck).toBeGreaterThan(-1);
    expect(open).toBeGreaterThan(shellCheck);
  });
});