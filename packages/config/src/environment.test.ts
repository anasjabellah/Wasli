import { describe, expect, it } from 'vitest';
import {
  applyMigrationEnv,
  assertStrictDatabase,
  isExactLoopbackHost,
  migrationDatasourceUrl,
  parseDatabaseIdentity,
  parseRedisEndpoint,
  protectMigrationEnv,
  redisUrlError,
  resolveMigrationDatabaseUrl,
  usesDevelopmentDatabase,
} from './environment.js';

const stagingOwner = 'postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full';
const stagingApp = 'postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full';
const localQa = 'postgresql://wasli:wasli@127.0.0.1:55432/wasli_qa';

describe('migration database target', () => {
  it('keeps the local development fallback and refuses it for staging and production', () => {
    expect(resolveMigrationDatabaseUrl({ NODE_ENV: 'development' })).toBe(
      'postgresql://wasli:wasli@127.0.0.1:55432/wasli?schema=public',
    );
    expect(() => resolveMigrationDatabaseUrl({ APP_ENV: 'staging', NODE_ENV: 'production' })).toThrow(/DATABASE_URL is required/);
    expect(() => resolveMigrationDatabaseUrl({ APP_ENV: 'production', NODE_ENV: 'production' })).toThrow(/DATABASE_URL is required/);
    expect(() => resolveMigrationDatabaseUrl({ NODE_ENV: 'test' })).toThrow(/DATABASE_URL is required/);
  });

  it('does not let an env file replace a staging or production database URL', () => {
    const shell = {
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      DATABASE_URL: stagingOwner,
      APP_DATABASE_URL: stagingApp,
      APP_DB_PASSWORD: 'another-horse-battery',
    };
    const current = {
      APP_ENV: 'development',
      NODE_ENV: 'development',
      DATABASE_URL: localQa,
      APP_DATABASE_URL: localQa,
      APP_DB_PASSWORD: 'wasli_app',
    };
    const protectedEnv = protectMigrationEnv(shell, current);
    expect(protectedEnv.DATABASE_URL).toBe(stagingOwner);
    expect(protectedEnv.APP_ENV).toBe('staging');
    expect(resolveMigrationDatabaseUrl(protectedEnv)).toBe(stagingOwner);
    expect(JSON.stringify(protectedEnv)).not.toContain('wasli_qa');
  });

  it('drops a file database URL when the production shell did not provide one', () => {
    const current = {
      NODE_ENV: 'development',
      DATABASE_URL: localQa,
      APP_DATABASE_URL: localQa,
    };
    const protectedEnv = protectMigrationEnv({ NODE_ENV: 'production' }, current);
    expect(protectedEnv.DATABASE_URL).toBeUndefined();
    expect(() => resolveMigrationDatabaseUrl(protectedEnv)).toThrow(/DATABASE_URL is required/);
    expect(() => resolveMigrationDatabaseUrl(protectedEnv)).not.toThrow(/wasli_qa/);
  });

  it('writes the protected URL back and leaves a rejected target unchanged', () => {
    const current = {
      NODE_ENV: 'development',
      DATABASE_URL: localQa,
      APP_DATABASE_URL: localQa,
    };
    expect(() => applyMigrationEnv({ NODE_ENV: 'production' }, current)).toThrow(/DATABASE_URL is required/);
    expect(current.DATABASE_URL).toBe(localQa);
    const accepted = {
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      DATABASE_URL: localQa,
      APP_DATABASE_URL: localQa,
      APP_DB_PASSWORD: 'wasli_app',
    };
    const shell = {
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      DATABASE_URL: stagingOwner,
      APP_DATABASE_URL: stagingApp,
      APP_DB_PASSWORD: 'another-horse-battery',
    };
    expect(applyMigrationEnv(shell, accepted)).toBe(stagingOwner);
    expect(accepted.DATABASE_URL).toBe(stagingOwner);
    expect(accepted.APP_DATABASE_URL).toBe(stagingApp);
  });

  it('rejects wasli and wasli_qa before a staging migration URL is returned', () => {
    for (const name of ['wasli', 'wasli_qa']) {
      const database = `postgresql://migrate:correct-horse-battery@db.internal:5432/${name}`;
      expect(() => resolveMigrationDatabaseUrl({
        APP_ENV: 'staging',
        NODE_ENV: 'production',
        DATABASE_URL: database,
        APP_DATABASE_URL: database,
        APP_DB_PASSWORD: 'another-horse-battery',
      })).toThrow(new RegExp(`cannot use database ${name}`));
    }
  });
});

const stagingPassword = 'correct-horse-battery';

function stagingUrl(options: { user?: string; host?: string; port?: string; name?: string; query?: string } = {}): string {
  const user = options.user ?? 'migrate';
  const host = options.host ?? 'db.internal';
  const port = options.port ?? '5432';
  const name = options.name ?? 'wasli_staging';
  const query = options.query === undefined ? 'sslmode=verify-full' : options.query;
  const suffix = query ? `?${query}` : '';
  return `postgresql://${user}:${stagingPassword}@${host}:${port}/${name}${suffix}`;
}

describe('postgres connection target', () => {
  it('rejects query parameters that replace the host, port, password, or user', () => {
    expect(() => parseDatabaseIdentity(stagingUrl({ query: 'host=prod.internal' }), 'DATABASE_URL')).toThrow(/cannot override the connection target/);
    expect(() => parseDatabaseIdentity(stagingUrl({ query: 'port=5433' }), 'DATABASE_URL')).toThrow(/cannot override the connection target/);
    expect(() => parseDatabaseIdentity(stagingUrl({ query: 'password=wasli' }), 'DATABASE_URL')).toThrow(/cannot override the connection target/);
    expect(() => parseDatabaseIdentity(stagingUrl({ query: 'user=attacker' }), 'DATABASE_URL')).toThrow(/cannot override the connection target/);
    expect(() => parseDatabaseIdentity(stagingUrl({ query: 'host=prod.internal&host=other.internal' }), 'DATABASE_URL')).toThrow(/duplicate connection parameters/);
    expect(() => parseDatabaseIdentity(stagingUrl({ query: 'port=5433&port=5434' }), 'DATABASE_URL')).toThrow(/duplicate connection parameters/);
  });

  it('rejects an encoded development password and a development password supplied in the query', () => {
    const encoded = 'postgresql://migrate:%77%61%73%6c%69@db.internal:5432/wasli_staging';
    expect(usesDevelopmentDatabase(encoded)).toBe(true);
    expect(() => assertStrictDatabase('staging', {
      DATABASE_URL: encoded,
      APP_DATABASE_URL: encoded,
      APP_DB_PASSWORD: 'another-horse-battery',
    })).toThrow(/development database credentials/);
    expect(usesDevelopmentDatabase(stagingUrl({ query: 'password=wasli_app' }))).toBe(true);
    expect(usesDevelopmentDatabase(stagingUrl())).toBe(false);
  });

  it('reads IPv4 and IPv6 hosts the way the database client does', () => {
    expect(parseDatabaseIdentity('postgresql://app:correct-horse-battery@10.1.2.3:5432/wasli_staging', 'DATABASE_URL')).toMatchObject({
      user: 'app',
      host: '10.1.2.3',
      port: '5432',
      name: 'wasli_staging',
    });
    expect(parseDatabaseIdentity('postgresql://app:correct-horse-battery@[2001:db8::1]:5432/wasli_staging', 'DATABASE_URL')).toMatchObject({
      host: '2001:db8::1',
      port: '5432',
      name: 'wasli_staging',
    });
    expect(parseDatabaseIdentity('postgresql://app:correct-horse-battery@[::1]/wasli_staging', 'DATABASE_URL').port).toBe('5432');
    expect(parseDatabaseIdentity(stagingUrl({ query: 'schema=public&sslmode=verify-full' }), 'DATABASE_URL').name).toBe('wasli_staging');
  });

  it('rejects mismatched effective host, port, database, or username', () => {
    const base = {
      APP_DB_PASSWORD: 'another-horse-battery',
      DATABASE_URL: stagingUrl(),
      APP_DATABASE_URL: stagingUrl({ user: 'app' }),
    };
    expect(() => assertStrictDatabase('staging', base)).not.toThrow();
    expect(() => assertStrictDatabase('staging', {
      ...base,
      APP_DATABASE_URL: stagingUrl({ user: 'app', host: 'other.internal' }),
    })).toThrow(/same database/);
    expect(() => assertStrictDatabase('staging', {
      ...base,
      APP_DATABASE_URL: stagingUrl({ user: 'app', port: '5433' }),
    })).toThrow(/same database/);
    expect(() => assertStrictDatabase('staging', {
      ...base,
      APP_DATABASE_URL: stagingUrl({ user: 'app', name: 'wasli_staging_other' }),
    })).toThrow(/same database/);
    expect(() => assertStrictDatabase('staging', {
      ...base,
      DATABASE_URL: 'postgresql://:correct-horse-battery@db.internal:5432/wasli_staging',
    })).toThrow(/must name their database users/);
    expect(() => resolveMigrationDatabaseUrl({
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      DATABASE_URL: stagingUrl({ query: 'host=prod.internal' }),
      APP_DATABASE_URL: stagingUrl({ user: 'app' }),
      APP_DB_PASSWORD: 'another-horse-battery',
    })).toThrow(/cannot override the connection target/);
  });

  it('rejects multi-host and malformed database URLs before a migration URL is returned', () => {
    expect(() => parseDatabaseIdentity('postgresql://app:correct-horse-battery@db.internal,other.internal:5432/wasli_staging', 'DATABASE_URL')).toThrow(/must identify one database/);
    expect(() => parseDatabaseIdentity('postgresql://app:correct-horse-battery@db.internal:5432,other.internal:5433/wasli_staging', 'DATABASE_URL')).toThrow(/must identify one database/);
    expect(() => parseDatabaseIdentity('not a url', 'DATABASE_URL')).toThrow(/must identify one database/);
    expect(() => parseDatabaseIdentity('http://db.internal/wasli_staging', 'DATABASE_URL')).toThrow(/must identify one database/);
    expect(() => resolveMigrationDatabaseUrl({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli?host=prod.internal',
    })).toThrow(/cannot override the connection target/);
  });
});

describe('redis connection target', () => {
  it('allows plaintext redis only for exact loopback hosts', () => {
    for (const url of ['redis://localhost:6379', 'redis://LOCALHOST:6379', 'redis://localhost.:6379', 'redis://127.0.0.1:6379', 'redis://[::1]:6379', 'redis://[0:0:0:0:0:0:0:1]:6379']) {
      expect(redisUrlError(url, true)).toBeNull();
      expect(isExactLoopbackHost(parseRedisEndpoint(url).host)).toBe(true);
    }
    expect(parseRedisEndpoint('redis://[::1]:6379')).toMatchObject({ host: '::1', port: 6379, tls: false });
  });

  it('rejects deceptive hostnames and remote plaintext redis', () => {
    for (const url of [
      'redis://evil.localhost:6379',
      'redis://127.0.0.1.localhost:6379',
      'redis://localhost.evil.com:6379',
      'redis://[::ffff:127.0.0.1]:6379',
      'redis://0.0.0.0:6379',
      'redis://2130706433:6379',
      'redis://127.0.0.1@cache.internal:6379',
      'redis://cache.internal:6379',
    ]) {
      expect(redisUrlError(url, true)).toMatch(/rediss:\/\//);
      expect(isExactLoopbackHost(parseRedisEndpoint(url).host)).toBe(false);
    }
    expect(redisUrlError('rediss://cache.internal:6379', true)).toBeNull();
    expect(parseRedisEndpoint('rediss://cache.internal:6379')).toMatchObject({ host: 'cache.internal', port: 6379, tls: true });
    expect(() => parseRedisEndpoint('redis://localhost:6379?host=cache.internal')).toThrow(/cannot override the connection target/);
  });
});

describe('remote database TLS', () => {
  const password = 'another-horse-battery';
  function strictPair(environment: 'staging' | 'production', query: string, host = 'db.internal'): {
    DATABASE_URL: string;
    APP_DATABASE_URL: string;
    APP_DB_PASSWORD: string;
  } {
    const name = environment === 'staging' ? 'wasli_staging' : 'wasli_prod';
    const database = `postgresql://migrate:correct-horse-battery@${host}:5432/${name}${query}`;
    const app = `postgresql://app:${password}@${host}:5432/${name}${query}`;
    return { DATABASE_URL: database, APP_DATABASE_URL: app, APP_DB_PASSWORD: password };
  }

  it('rejects remote staging and production TLS that does not verify the server certificate', () => {
    const rejected = [
      '?sslmode=disable',
      '?sslmode=allow',
      '?sslmode=prefer',
      '?sslmode=require',
      '?sslmode=verify-ca',
      '?sslmode=no-verify',
      '?sslmode=VERIFY-FULL',
      '?ssl=true',
      '?ssl=1',
      '?ssl=0',
      '',
      '?uselibpqcompat=true&sslmode=disable',
      '?uselibpqcompat=true&sslmode=require',
      '?uselibpqcompat=true&sslmode=verify-ca',
      '?uselibpqcompat=true&sslmode=verify-full',
      '?sslmode=verify-full&ssl=0',
      '?sslmode=verify-full&sslmode=no-verify',
      '?sslmode=verify-full&sslaccept=accept_invalid_certs',
    ];
    for (const environment of ['staging', 'production'] as const) {
      for (const query of rejected) {
        expect(() => assertStrictDatabase(environment, strictPair(environment, query))).toThrow(/sslmode=verify-full/);
      }
    }
  });

  it('accepts remote verify-full and gives the migration engine its verified mode', () => {
    expect(() => assertStrictDatabase('staging', strictPair('staging', '?sslmode=verify-full'))).not.toThrow();
    expect(() => assertStrictDatabase('production', strictPair('production', '?sslmode=verify-full&sslaccept=strict'))).not.toThrow();
    expect(() => assertStrictDatabase('staging', strictPair('staging', '?sslmode=verify-full&sslnegotiation=direct'))).not.toThrow();
    const source = {
      APP_ENV: 'staging' as const,
      NODE_ENV: 'production',
      ...strictPair('staging', '?sslmode=verify-full&schema=public'),
    };
    expect(resolveMigrationDatabaseUrl(source)).toContain('sslmode=verify-full');
    const migrated = new URL(migrationDatasourceUrl(source));
    expect(migrated.searchParams.getAll('sslmode')).toEqual(['require']);
    expect(migrated.searchParams.get('sslaccept')).toBe('strict');
    expect(migrated.searchParams.get('schema')).toBe('public');
    expect(migrated.hostname).toBe('db.internal');
    expect(migrated.pathname).toBe('/wasli_staging');
    expect(decodeURIComponent(migrated.username)).toBe('migrate');
    const ca = 'C:/wasli/test-ca.pem';
    const withCa = {
      APP_ENV: 'production' as const,
      NODE_ENV: 'production',
      ...strictPair('production', `?sslmode=verify-full&sslrootcert=${encodeURIComponent(ca)}`),
    };
    expect(() => assertStrictDatabase('production', withCa)).not.toThrow();
    const migratedCa = new URL(migrationDatasourceUrl(withCa));
    expect(migratedCa.searchParams.get('sslmode')).toBe('require');
    expect(migratedCa.searchParams.get('sslaccept')).toBe('strict');
    expect(migratedCa.searchParams.get('sslrootcert')).toBe(ca);
    expect(migratedCa.searchParams.get('sslcert')).toBe(ca);
    expect(() => assertStrictDatabase('production', {
      ...withCa,
      APP_DATABASE_URL: strictPair('production', '?sslmode=verify-full').APP_DATABASE_URL,
    })).toThrow(/same custom CA/);
    expect(() => resolveMigrationDatabaseUrl({
      APP_ENV: 'production',
      NODE_ENV: 'production',
      ...strictPair('production', '?sslmode=disable'),
    })).toThrow(/sslmode=verify-full/);
  });

  it('keeps plaintext TLS exceptions on exact loopback hosts and preserves local development', () => {
    expect(() => assertStrictDatabase('staging', strictPair('staging', '?sslmode=disable', '127.0.0.1'))).not.toThrow();
    expect(() => assertStrictDatabase('staging', strictPair('staging', '?sslmode=disable', '[::1]'))).not.toThrow();
    expect(() => assertStrictDatabase('staging', strictPair('staging', '?sslmode=disable', 'evil.localhost'))).toThrow(/requires TLS/);
    const loopback = {
      APP_ENV: 'staging' as const,
      NODE_ENV: 'production',
      ...strictPair('staging', '?sslmode=disable', '127.0.0.1'),
    };
    expect(migrationDatasourceUrl(loopback)).toContain('sslmode=disable');
    expect(migrationDatasourceUrl(loopback)).not.toContain('sslaccept=strict');
    expect(migrationDatasourceUrl({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli?sslmode=disable',
    })).toContain('sslmode=disable');
    expect(resolveMigrationDatabaseUrl({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli?sslmode=disable',
    })).toContain('sslmode=disable');
    expect(resolveMigrationDatabaseUrl({ NODE_ENV: 'development' })).toBe(
      'postgresql://wasli:wasli@127.0.0.1:55432/wasli?schema=public',
    );
  });
});
