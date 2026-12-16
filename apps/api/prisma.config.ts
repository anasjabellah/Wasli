import dotenv from 'dotenv';
import { defineConfig } from 'prisma/config';
import { applyMigrationEnv, migrationDatasourceUrl, type MigrationEnv } from '@wasli/config';
import { assertConfiguredDatabaseTls } from './src/prisma/postgres-tls.js';

const shell: MigrationEnv = {
  APP_ENV: process.env.APP_ENV,
  NODE_ENV: process.env.NODE_ENV,
  DATABASE_URL: process.env.DATABASE_URL,
  APP_DATABASE_URL: process.env.APP_DATABASE_URL,
  APP_DB_PASSWORD: process.env.APP_DB_PASSWORD,
};

dotenv.config({ override: true });

applyMigrationEnv(shell, process.env);
assertConfiguredDatabaseTls(process.env);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: migrationDatasourceUrl(process.env),
  },
});
