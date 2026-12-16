import { isExactLoopbackHost, parseDatabaseIdentity } from '@wasli/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { nodePostgresTlsProof, postgresTlsParametersPresent } from './postgres-tls.js';

export function createPrismaClient(connectionString: string): PrismaClient {
  const identity = parseDatabaseIdentity(connectionString, 'DATABASE_URL');
  if (!isExactLoopbackHost(identity.host) && postgresTlsParametersPresent(connectionString)) {
    nodePostgresTlsProof(connectionString);
  }
  const pool = new Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
  });
  const adapter = new PrismaPg(pool, { disposeExternalPool: true });
  return new PrismaClient({ adapter });
}
