import dotenv from 'dotenv';
import pg from 'pg';
import { applyMigrationEnv, parseDatabaseIdentity, resolveAppEnvironment, shellIsStrict, type MigrationEnv } from '@wasli/config';
import { assertConfiguredDatabaseTls } from '../prisma/postgres-tls.js';

const shell: MigrationEnv = {
  APP_ENV: process.env.APP_ENV,
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  APP_DATABASE_URL: process.env.APP_DATABASE_URL,
  APP_DB_PASSWORD: process.env.APP_DB_PASSWORD,
};

dotenv.config({ override: true });

const protectedEnv = {
  APP_ENV: process.env.APP_ENV,
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  APP_DATABASE_URL: process.env.APP_DATABASE_URL,
  APP_DB_PASSWORD: process.env.APP_DB_PASSWORD,
};
const strict = shellIsStrict(shell);
if (strict) {
  protectedEnv.APP_ENV = shell.APP_ENV ?? protectedEnv.APP_ENV;
  protectedEnv.NODE_ENV = shell.NODE_ENV ?? protectedEnv.NODE_ENV;
  protectedEnv.DATABASE_URL = shell.DATABASE_URL;
  protectedEnv.APP_DATABASE_URL = shell.APP_DATABASE_URL;
  protectedEnv.APP_DB_PASSWORD = shell.APP_DB_PASSWORD;
}
if (!protectedEnv.DATABASE_URL?.trim()) {
  throw new Error('DATABASE_URL is required to create the application role');
}

const environment = resolveAppEnvironment(protectedEnv);
const password = protectedEnv.APP_DB_PASSWORD;
if ((environment === 'staging' || environment === 'production') && (!password || password === 'wasli' || password === 'wasli_app')) {
  throw new Error('APP_DB_PASSWORD is required and cannot be a development password');
}

applyMigrationEnv(shell, process.env);
assertConfiguredDatabaseTls(protectedEnv);
const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required to create the application role');
}
const expectedName = parseDatabaseIdentity(connectionString, 'DATABASE_URL').name;
const rolePassword = password || 'wasli_app';
const client = new pg.Client({ connectionString });
await client.connect();

try {
  const existing = await client.query(`SELECT 1 FROM pg_roles WHERE rolname = 'wasli_app'`);
  if (existing.rowCount === 0) {
    const statement = await client.query<{ stmt: string }>(
      `SELECT format(
         'CREATE ROLE wasli_app LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE',
         $1::text
       ) AS stmt`,
      [rolePassword],
    );
    await client.query(statement.rows[0]?.stmt ?? '');
  }

  const database = await client.query<{ name: string }>('SELECT current_database() AS name');
  if (database.rows[0]?.name !== expectedName) {
    throw new Error('Connected database does not match the configured database name');
  }

  await client.query(`GRANT CONNECT ON DATABASE "${expectedName}" TO wasli_app`);
  await client.query('GRANT USAGE ON SCHEMA public TO wasli_app');
} finally {
  await client.end();
}

