import { createRequire } from 'node:module';
import { X509Certificate } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import {
  assertRemoteDatabaseVerification,
  isExactLoopbackHost,
  isStrictAppEnvironment,
  parseDatabaseIdentity,
  resolveAppEnvironment,
} from '@wasli/config';

const require = createRequire(import.meta.url);
const ConnectionParameters = require('pg/lib/connection-parameters') as new (connectionString: string) => { ssl?: unknown };

const tlsParameterNames = new Set(['ssl', 'sslmode', 'sslrootcert', 'sslaccept', 'uselibpqcompat', 'sslnegotiation']);

export type PostgresTlsProof = {
  rejectUnauthorized: true;
  servername?: string;
  ca?: string;
};

type StrictTlsSource = {
  APP_ENV?: string;
  NODE_ENV?: string;
  DATABASE_URL?: string;
  APP_DATABASE_URL?: string;
};

export function postgresTlsParametersPresent(connectionString: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    return false;
  }
  for (const [key] of parsed.searchParams.entries()) {
    if (tlsParameterNames.has(key.toLowerCase())) return true;
  }
  return false;
}

export function assertConfiguredDatabaseTls(source: StrictTlsSource): void {
  const environment = resolveAppEnvironment({ APP_ENV: source.APP_ENV, NODE_ENV: source.NODE_ENV });
  if (!isStrictAppEnvironment(environment)) return;
  const targets = [
    [source.DATABASE_URL, 'DATABASE_URL'],
    [source.APP_DATABASE_URL, 'APP_DATABASE_URL'],
  ] as const;
  for (const [value, label] of targets) {
    if (!value?.trim()) continue;
    if (isExactLoopbackHost(parseDatabaseIdentity(value, label).host)) continue;
    nodePostgresTlsProof(value, label);
  }
}

// pg 8.23.1 builds TLS with tls.connect. An omitted rejectUnauthorized is true
// there. A TLSSocket constructed directly defaults the same flag to false, so
// this proof uses tls.connect on an unconnected socket and does not contact a
// database.
export function nodePostgresTlsProof(connectionString: string, label = 'DATABASE_URL'): PostgresTlsProof {
  const identity = parseDatabaseIdentity(connectionString, label);
  const failure = `${label} requires TLS certificate verification (sslmode=verify-full) for a remote database`;
  if (isExactLoopbackHost(identity.host)) throw new Error(failure);
  assertRemoteDatabaseVerification(connectionString, label);

  const parsed = new URL(connectionString);
  const roots = parsed.searchParams.getAll('sslrootcert');
  const expectsCa = roots.length === 1 && roots[0] !== '';
  let ssl: unknown;
  try {
    ssl = new ConnectionParameters(connectionString).ssl;
  } catch {
    throw new Error(`${label} custom CA is missing or invalid`);
  }
  if (!ssl || typeof ssl !== 'object') throw new Error(failure);
  const sslRecord = ssl as { rejectUnauthorized?: boolean; checkServerIdentity?: unknown; ca?: unknown };
  if (sslRecord.rejectUnauthorized === false || typeof sslRecord.checkServerIdentity === 'function') {
    throw new Error(failure);
  }
  const ca = typeof sslRecord.ca === 'string' ? sslRecord.ca : undefined;
  if (expectsCa) {
    if (!ca || ca.length > 1_000_000) throw new Error(`${label} custom CA is missing or invalid`);
    try {
      assertCaMaterial(ca);
    } catch {
      throw new Error(`${label} custom CA is missing or invalid`);
    }
  } else if (ca) {
    throw new Error(`${label} custom CA is missing or invalid`);
  }

  const options: tls.ConnectionOptions = { host: identity.host };
  Object.assign(options, sslRecord);
  if (net.isIP(identity.host) === 0) options.servername = identity.host;
  const socket = new net.Socket();
  socket.on('error', () => undefined);
  let secure: tls.TLSSocket | undefined;
  try {
    secure = tls.connect({ ...options, socket });
    secure.on('error', () => undefined);
    const rejectUnauthorized = (secure as tls.TLSSocket & { _rejectUnauthorized?: boolean })._rejectUnauthorized === true;
    const servername = typeof options.servername === 'string' ? options.servername : undefined;
    const hostnameChecked = net.isIP(identity.host) === 0 ? servername === identity.host : options.host === identity.host;
    if (!rejectUnauthorized || !hostnameChecked) throw new Error(failure);
    return { rejectUnauthorized: true, servername, ca };
  } finally {
    secure?.destroy();
    socket.destroy();
  }
}

function assertCaMaterial(ca: string): void {
  const blocks = ca.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g);
  if (!blocks || blocks.length === 0) throw new Error('invalid certificate');
  for (const block of blocks) new X509Certificate(block);
  tls.createSecureContext({ ca });
}
