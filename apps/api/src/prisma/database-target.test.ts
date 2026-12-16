import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { migrationDatasourceUrl, parseDatabaseIdentity, parseRedisEndpoint } from '@wasli/config';
import { redisConnectionTarget } from '../auth/redis-rate-limit-store.js';
import { openConfiguredPrisma } from './prisma.service.js';
import { nodePostgresTlsProof } from './postgres-tls.js';

const require = createRequire(import.meta.url);
const ConnectionParameters = require('pg/lib/connection-parameters') as new (connectionString: string) => {
  ssl?: { rejectUnauthorized?: boolean; ca?: string };
};
const parse = require('pg-connection-string') as (value: string) => {
  host?: string | null;
  port?: string | null;
  user?: string | null;
  database?: string | null;
  password?: string | null;
};

describe('database client target', () => {
  it('matches pg-connection-string 2.14.1 and rejects the overrides that parser applies', () => {
    const samples = [
      'postgresql://app:correct-horse-battery@10.1.2.3:5432/wasli_staging',
      'postgresql://app:correct-horse-battery@[2001:db8::1]:5432/wasli_staging',
      'postgresql://wasli:wasli@127.0.0.1:55432/wasli?schema=public',
    ];
    for (const sample of samples) {
      const ours = parseDatabaseIdentity(sample, 'DATABASE_URL');
      const effective = parse(sample);
      expect(ours.host).toBe((effective.host ?? '').toLowerCase());
      expect(ours.port).toBe(effective.port || '5432');
      expect(ours.user).toBe(effective.user);
      expect(ours.name).toBe(effective.database);
    }
    const overridden = 'postgresql://app:correct-horse-battery@db.internal:5432/wasli_staging?host=prod.internal&port=5433&user=attacker&password=wasli';
    expect(() => parseDatabaseIdentity(overridden, 'DATABASE_URL')).toThrow(/cannot override the connection target/);
    const effective = parse(overridden);
    expect(effective.host).toBe('prod.internal');
    expect(effective.port).toBe('5433');
    expect(effective.user).toBe('attacker');
    expect(effective.password).toBe('wasli');
    expect(effective.database).toBe('wasli_staging');
  });

  it('validates the API connection before creating a Prisma client', () => {
    const create = vi.fn();
    expect(() => openConfiguredPrisma({
      APP_ENV: 'staging',
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_staging?host=prod.internal',
      APP_DATABASE_URL: 'postgresql://app:another-horse-battery@db.internal:5432/wasli_staging',
      APP_DB_PASSWORD: 'another-horse-battery',
    }, create)).toThrow(/cannot override the connection target/);
    expect(() => openConfiguredPrisma({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://app:correct-horse-battery@db.internal:5432/wasli_prod?port=5433',
      APP_DATABASE_URL: 'postgresql://app:correct-horse-battery@db.internal:5432/wasli_prod',
      APP_DB_PASSWORD: 'another-horse-battery',
    }, create)).toThrow(/cannot override the connection target/);
    expect(create).not.toHaveBeenCalled();
    const development = vi.fn((url: string) => ({ url }));
    openConfiguredPrisma({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://wasli:wasli@127.0.0.1:55432/wasli?schema=public',
    }, development);
    expect(development).toHaveBeenCalledOnce();
  });

  it('rejects remote staging and production clients that do not verify TLS before creating Prisma', () => {
    const create = vi.fn();
    const unverified = [
      'sslmode=disable',
      'sslmode=require',
      'sslmode=prefer',
      'sslmode=allow',
      'sslmode=verify-ca',
      'sslmode=no-verify',
      'ssl=true',
      'ssl=1',
      'uselibpqcompat=true&sslmode=require',
      'uselibpqcompat=true&sslmode=verify-full',
    ];
    for (const query of unverified) {
      expect(() => openConfiguredPrisma({
        APP_ENV: 'staging',
        NODE_ENV: 'production',
        DATABASE_URL: `postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_staging?${query}`,
        APP_DATABASE_URL: `postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?${query}`,
        APP_DB_PASSWORD: 'another-horse-battery',
      }, create)).toThrow(/sslmode=verify-full/);
      expect(() => openConfiguredPrisma({
        APP_ENV: 'production',
        NODE_ENV: 'production',
        DATABASE_URL: `postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_prod?${query}`,
        APP_DATABASE_URL: `postgresql://app:another-horse-battery@db.internal:5432/wasli_prod?${query}`,
        APP_DB_PASSWORD: 'another-horse-battery',
      }, create)).toThrow(/sslmode=verify-full/);
    }
    expect(create).not.toHaveBeenCalled();
    const verified = {
      APP_ENV: 'staging' as const,
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full',
      APP_DATABASE_URL: 'postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full',
      APP_DB_PASSWORD: 'another-horse-battery',
    };
    openConfiguredPrisma(verified, create);
    expect(create).toHaveBeenCalledOnce();
    expect(create.mock.calls[0]?.[0]).toContain('sslmode=verify-full');
    const migrated = new URL(migrationDatasourceUrl(verified));
    expect(migrated.searchParams.get('sslmode')).toBe('require');
    expect(migrated.searchParams.get('sslaccept')).toBe('strict');
    expect(migrated.searchParams.getAll('sslmode')).toEqual(['require']);
  });

  it('proves the node client verifies verify-full and rejects a missing or invalid custom CA before connect', () => {
    const verifyFull = 'postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full';
    const previous = process.env.PGSSLMODE;
    process.env.PGSSLMODE = 'no-verify';
    try {
      const proof = nodePostgresTlsProof(verifyFull);
      expect(proof.rejectUnauthorized).toBe(true);
      expect(proof.servername).toBe('db.internal');
      expect(proof.ca).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.PGSSLMODE;
      else process.env.PGSSLMODE = previous;
    }
    const parameters = new ConnectionParameters('postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=no-verify');
    expect(parameters.ssl?.rejectUnauthorized).toBe(false);
    expect(() => nodePostgresTlsProof('postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=no-verify')).toThrow(/sslmode=verify-full/);
    expect(() => nodePostgresTlsProof('postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?uselibpqcompat=true&sslmode=require')).toThrow(/sslmode=verify-full/);

    const directory = mkdtempSync(join(tmpdir(), 'wasli-ca-'));
    const missing = join(directory, 'missing.pem');
    const invalid = join(directory, 'invalid.pem');
    const valid = join(directory, 'ca.pem');
    writeFileSync(invalid, 'not a certificate');
    writeFileSync(valid, testCaPem);
    const create = vi.fn();
    try {
      expect(() => openConfiguredPrisma({
        APP_ENV: 'staging',
        NODE_ENV: 'production',
        DATABASE_URL: `postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full&sslrootcert=${encodeURIComponent(missing)}`,
        APP_DATABASE_URL: `postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full&sslrootcert=${encodeURIComponent(missing)}`,
        APP_DB_PASSWORD: 'another-horse-battery',
      }, create)).toThrow(/custom CA is missing or invalid/);
      expect(() => openConfiguredPrisma({
        APP_ENV: 'production',
        NODE_ENV: 'production',
        DATABASE_URL: `postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_prod?sslmode=verify-full&sslrootcert=${encodeURIComponent(invalid)}`,
        APP_DATABASE_URL: `postgresql://app:another-horse-battery@db.internal:5432/wasli_prod?sslmode=verify-full&sslrootcert=${encodeURIComponent(invalid)}`,
        APP_DB_PASSWORD: 'another-horse-battery',
      }, create)).toThrow(/custom CA is missing or invalid/);
      expect(create).not.toHaveBeenCalled();
      const proof = nodePostgresTlsProof(`postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full&sslrootcert=${encodeURIComponent(valid)}`);
      expect(proof.rejectUnauthorized).toBe(true);
      expect(proof.servername).toBe('db.internal');
      expect(proof.ca).toBe(readFileSync(valid, 'utf8'));
      const verified = {
        APP_ENV: 'staging' as const,
        NODE_ENV: 'production',
        DATABASE_URL: `postgresql://migrate:correct-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full&sslrootcert=${encodeURIComponent(valid)}`,
        APP_DATABASE_URL: `postgresql://app:another-horse-battery@db.internal:5432/wasli_staging?sslmode=verify-full&sslrootcert=${encodeURIComponent(valid)}`,
        APP_DB_PASSWORD: 'another-horse-battery',
      };
      openConfiguredPrisma(verified, create);
      expect(create).toHaveBeenCalledOnce();
      const migrated = new URL(migrationDatasourceUrl(verified));
      expect(migrated.searchParams.get('sslmode')).toBe('require');
      expect(migrated.searchParams.get('sslaccept')).toBe('strict');
      expect(migrated.searchParams.get('sslcert')).toBe(valid);
      expect(migrated.searchParams.get('sslrootcert')).toBe(valid);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('validates migration and role setup before a database client is constructed', () => {
    const config = readFileSync(new URL('../../prisma.config.ts', import.meta.url), 'utf8');
    const role = readFileSync(new URL('../scripts/ensure-app-role.ts', import.meta.url), 'utf8');
    const client = readFileSync(new URL('./prisma-client.ts', import.meta.url), 'utf8');
    const service = readFileSync(new URL('./prisma.service.ts', import.meta.url), 'utf8');
    expect(config.indexOf('assertConfiguredDatabaseTls(process.env)')).toBeLessThan(config.indexOf('migrationDatasourceUrl(process.env)'));
    expect(config).toContain('url: migrationDatasourceUrl(process.env)');
    expect(role.indexOf('assertConfiguredDatabaseTls(protectedEnv)')).toBeLessThan(role.indexOf('new pg.Client'));
    expect(role.indexOf('parseDatabaseIdentity(connectionString')).toBeLessThan(role.indexOf('new pg.Client'));
    expect(service.indexOf('assertConfiguredDatabaseTls(source)')).toBeLessThan(service.indexOf('return create(connectionString)'));
    expect(client.indexOf('nodePostgresTlsProof(connectionString)')).toBeLessThan(client.indexOf('new Pool'));
  });

  it('uses the same Redis host for validation and the rate-limit client', () => {
    const urls = [
      'redis://localhost:6379',
      'redis://127.0.0.1:6379',
      'redis://[::1]:6379',
      'rediss://cache.internal:6379',
      'redis://evil.localhost:6379',
      'redis://127.0.0.1.localhost:6379',
      'redis://localhost.evil.com:6379',
    ];
    for (const url of urls) {
      expect(redisConnectionTarget(url)).toEqual(parseRedisEndpoint(url));
    }
    expect(redisConnectionTarget('redis://[::1]:6379').host).toBe('::1');
    expect(redisConnectionTarget('redis://evil.localhost:6379').host).toBe('evil.localhost');
  });
});

const testCaPem = `-----BEGIN CERTIFICATE-----
MIIDLjCCAhagAwIBAgIQGJL3xj6WnLdM4q1EiO+wgDANBgkqhkiG9w0BAQsFADAeMRwwGgYDVQQD
DBN3YXNsaS10ZXN0LmludGVybmFsMB4XDTI2MTIxNjEwMzUwN1oXDTMxMTIxNjEwNDUwNlowHjEc
MBoGA1UEAwwTd2FzbGktdGVzdC5pbnRlcm5hbDCCASIwDQYJKoZIhvcNAQEBBQADggEPADCCAQoC
ggEBAOYdVkqAWw4TDmi+3d8F0NJhaodBxSFh4hYrsWmU8MpV6J2yrkVcGFjbj3f/uJ8TrtmauRzl
m7W7VbfBOYT8ME96cMz2NyqWGz7VXe7a/hqjsjzOkZ6kNVMdMxQNyC/aNG58taEuxlBZQkimjlpO
jjSiNk7mqHu/XYbSfDxSW+ROuVrsjJhlu4M6/rtA4LFZxtmeitBu/v0GgBjiVhyulwDhQ2JSRmHf
ZbATm0j2JfjvjnH2ZNVpfo8S8sUVi9Rd8JECETE+ccGSB1iX8gorGhgAfd4ShP2nyZE9ZDIy/NC+
GVhCQCmDUzJJLazGoUm/7anwctHljGdbkz4v/V3p4R0CAwEAAaNoMGYwDgYDVR0PAQH/BAQDAgWg
MB0GA1UdJQQWMBQGCCsGAQUFBwMCBggrBgEFBQcDATAWBgNVHREEDzANggtkYi5pbnRlcm5hbDAd
BgNVHQ4EFgQU5kRneLK3yY8d8Y+ylHlcajxHuqIwDQYJKoZIhvcNAQELBQADggEBACWafaStzK/0
iHgyzdW/rXbYcYZnhskAdrnFWhWFCn0UmPDU4O8Jz07FASyR5l9mAurMB+LGRDYmCULQUq6psd+d
wS8AslK+POhyQ4aINJ8coHj9nLAVIzAcfpRPtaBmLZCL55vlhzVOH06FNkTjcthBcEUUXax+PFBg
rjPE7QnRmm6/MCVAWv+n/vuVuXqeo7coHkicfCfZJ8irCvzlJhwaTMrziFNsZfOZAstVyB6f4YvP
/cmid6Bt+K32jQHrZxdmJQk4QVW7yBPG5p3tnKSHrSehd4c9X2o2+rsirudEIggOsgUVSj+DEki+
bDP9pXEpj3T9D2EJI82L8uS5v7E=
-----END CERTIFICATE-----
`;
