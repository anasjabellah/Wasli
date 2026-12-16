import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { assertDevSeedEnvironment, openDevSeedDatabase } from './dev-seed-guard.js';

const databaseUrl = 'postgresql://wasli:wasli@127.0.0.1:55432/wasli?schema=public';

describe('development seed guard', () => {
  it('rejects staging and production before a database client is created', () => {
    const create = vi.fn();
    expect(() => openDevSeedDatabase({ APP_ENV: 'staging', NODE_ENV: 'production', DATABASE_URL: databaseUrl }, create)).toThrow(/staging or production/);
    expect(() => openDevSeedDatabase({ APP_ENV: 'production', NODE_ENV: 'production', DATABASE_URL: databaseUrl }, create)).toThrow(/staging or production/);
    expect(() => openDevSeedDatabase({ NODE_ENV: 'production', DATABASE_URL: databaseUrl }, create)).toThrow(/staging or production/);
    expect(() => assertDevSeedEnvironment({ APP_ENV: 'development', NODE_ENV: 'production' })).toThrow(/staging or production/);
    expect(() => assertDevSeedEnvironment({ APP_ENV: 'staging', NODE_ENV: 'development' })).toThrow(/staging or production/);
    expect(create).not.toHaveBeenCalled();
  });

  it('keeps development and test execution available', () => {
    expect(() => assertDevSeedEnvironment({})).not.toThrow();
    expect(() => assertDevSeedEnvironment({ APP_ENV: 'development', NODE_ENV: 'development' })).not.toThrow();
    expect(() => assertDevSeedEnvironment({ APP_ENV: 'test', NODE_ENV: 'test' })).not.toThrow();
    const create = vi.fn((url: string) => ({ url }));
    expect(openDevSeedDatabase({ NODE_ENV: 'development', DATABASE_URL: databaseUrl }, create)).toEqual({ url: databaseUrl });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(databaseUrl);
  });

  it('checks the shell environment before the seed script opens Prisma', () => {
    const source = readFileSync(new URL('./seed-parent-dev.ts', import.meta.url), 'utf8');
    const shellCheck = source.indexOf('assertDevSeedEnvironment(shell)');
    const open = source.indexOf('openDevSeedDatabase(process.env');
    expect(shellCheck).toBeGreaterThan(-1);
    expect(open).toBeGreaterThan(shellCheck);
    expect(source.indexOf('createPrismaClient(databaseUrl)')).toBe(-1);
  });
});
