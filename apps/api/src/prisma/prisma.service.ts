import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { assertStrictDatabase, isStrictAppEnvironment, parseDatabaseIdentity, resolveAppEnvironment } from '@wasli/config';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { createPrismaClient } from './prisma-client.js';
import { assertConfiguredDatabaseTls } from './postgres-tls.js';
import { applyPlatformScope, applyTenantScope } from './tenant-scope.js';

// The first connection to Postgres can take longer than Prisma's 2s default.
const transactionOptions = { maxWait: 10_000, timeout: 15_000 } as const;

@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  readonly client: PrismaClient;

  constructor(config: ConfigService) {
    this.client = openConfiguredPrisma({
      APP_ENV: config.get<string>('APP_ENV'),
      NODE_ENV: config.get<string>('NODE_ENV'),
      DATABASE_URL: config.get<string>('DATABASE_URL'),
      APP_DATABASE_URL: config.get<string>('APP_DATABASE_URL'),
      APP_DB_PASSWORD: config.get<string>('APP_DB_PASSWORD'),
    }, createPrismaClient);
  }

  async onModuleInit(): Promise<void> {
    await this.ping().catch(() => undefined);
  }

  async ping(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`;
  }

  async withTenant<T>(
    centerId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
    userId?: string,
  ): Promise<T> {
    return this.client.$transaction(async (tx) => {
      await applyTenantScope(tx, centerId, userId);
      return fn(tx);
    }, transactionOptions);
  }

  async withPlatformAccess<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.client.$transaction(async (tx) => {
      await applyPlatformScope(tx);
      return fn(tx);
    }, transactionOptions);
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}

export function openConfiguredPrisma<T>(
  source: { APP_ENV?: string; NODE_ENV?: string; DATABASE_URL?: string; APP_DATABASE_URL?: string; APP_DB_PASSWORD?: string },
  create: (connectionString: string) => T,
): T {
  const environment = resolveAppEnvironment({ APP_ENV: source.APP_ENV, NODE_ENV: source.NODE_ENV });
  if (isStrictAppEnvironment(environment)) {
    assertStrictDatabase(environment, source);
    assertConfiguredDatabaseTls(source);
  }
  const appUrl = source.APP_DATABASE_URL?.trim();
  const connectionString = appUrl || source.DATABASE_URL?.trim();
  if (!connectionString) throw new Error('DATABASE_URL is required');
  parseDatabaseIdentity(connectionString, appUrl ? 'APP_DATABASE_URL' : 'DATABASE_URL');
  return create(connectionString);
}
