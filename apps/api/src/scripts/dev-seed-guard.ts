import { parseDatabaseIdentity } from '@wasli/config';

export function assertDevSeedEnvironment(source: { APP_ENV?: string; NODE_ENV?: string }): void {
  const appEnv = source.APP_ENV?.trim() ?? '';
  const nodeEnv = source.NODE_ENV?.trim() ?? '';
  const development = (appEnv === '' || appEnv === 'development') && (nodeEnv === '' || nodeEnv === 'development');
  const test = nodeEnv === 'test' && (appEnv === '' || appEnv === 'test');
  if (!development && !test) {
    throw new Error('Development seed cannot run in staging or production');
  }
}

export function openDevSeedDatabase<T>(
  source: { APP_ENV?: string; NODE_ENV?: string; DATABASE_URL?: string },
  create: (connectionString: string) => T,
): T {
  assertDevSeedEnvironment(source);
  const connectionString = source.DATABASE_URL?.trim();
  if (!connectionString) throw new Error('DATABASE_URL is required');
  parseDatabaseIdentity(connectionString, 'DATABASE_URL');
  return create(connectionString);
}
