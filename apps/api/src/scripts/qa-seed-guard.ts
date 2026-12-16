import { parseDatabaseIdentity } from '@wasli/config';

export function assertQaSeedEnvironment(source: { APP_ENV?: string; NODE_ENV?: string }): void {
  const appEnv = source.APP_ENV?.trim() ?? '';
  const nodeEnv = source.NODE_ENV?.trim() ?? '';
  const development = appEnv === 'development' && nodeEnv === 'development';
  const test = appEnv === 'test' && nodeEnv === 'test';
  if (!development && !test) {
    throw new Error('QA seed cannot run in staging or production');
  }
}

export function openQaSeedClients<T>(
  source: { APP_ENV?: string; NODE_ENV?: string; DATABASE_URL?: string; APP_DATABASE_URL?: string },
  create: (connectionString: string) => T,
): { owner: T; app: T } {
  assertQaSeedEnvironment(source);
  const ownerUrl = source.DATABASE_URL?.trim();
  const appUrl = source.APP_DATABASE_URL?.trim();
  assertQaDatabaseName(ownerUrl, 'DATABASE_URL');
  assertQaDatabaseName(appUrl, 'APP_DATABASE_URL');
  return { owner: create(ownerUrl ?? ''), app: create(appUrl ?? '') };
}

function assertQaDatabaseName(value: string | undefined, label: string): void {
  if (!value) throw new Error(`${label} is required`);
  let name = '';
  try {
    name = parseDatabaseIdentity(value, label).name;
  } catch {
    throw new Error(`${label} is not a usable database URL`);
  }
  if (name !== 'wasli_qa') throw new Error(`${label} is not wasli_qa`);
}
