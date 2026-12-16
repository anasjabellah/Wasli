const insecureSecretMarkers = [
  'dev-only',
  'wasli-dev-',
  'change-me',
  'changeme',
  'placeholder',
  'replace-me',
  'your-secret',
];

const developmentDatabasePasswords = new Set(['wasli', 'wasli_app']);
const forbiddenDatabaseNames = new Set(['wasli', 'wasli_qa', 'postgres', 'template0', 'template1']);
const developmentDatabaseUrl = 'postgresql://wasli:wasli@127.0.0.1:55432/wasli?schema=public';

export type AppEnvironment = 'development' | 'test' | 'staging' | 'production';

export type MigrationEnv = {
  APP_ENV?: string;
  NODE_ENV?: string;
  DATABASE_URL?: string;
  APP_DATABASE_URL?: string;
  APP_DB_PASSWORD?: string;
};

export type DatabaseIdentity = {
  name: string;
  host: string;
  port: string;
  user: string;
};

export type RedisEndpoint = {
  protocol: 'redis:' | 'rediss:';
  host: string;
  port: number;
  tls: boolean;
};

// pg-connection-string 2.14.1 copies every query parameter onto the connection
// config. host, port, user, and password then replace the URL authority, and
// sslcert, sslkey, and sslrootcert are read from disk during parse. Client
// certificate material stays rejected. sslrootcert is the server CA and is
// checked separately before a client is constructed.
const connectionOverrideKeys = new Set([
  'host',
  'hostname',
  'hostaddr',
  'port',
  'user',
  'password',
  'passfile',
  'database',
  'dbname',
  'service',
  'sslcert',
  'sslkey',
  'sslcrl',
  'sslpassword',
]);

export function isAppEnvironment(value: string): value is AppEnvironment {
  return value === 'development' || value === 'test' || value === 'staging' || value === 'production';
}

export function inferAppEnvironment(nodeEnv: string | undefined): AppEnvironment {
  if (nodeEnv === 'production') return 'production';
  if (nodeEnv === 'test') return 'test';
  return 'development';
}

export function resolveAppEnvironment(source: { APP_ENV?: string; NODE_ENV?: string }): AppEnvironment {
  const nodeEnv = source.NODE_ENV?.trim() || 'development';
  const requested = source.APP_ENV?.trim();
  if (!requested) return inferAppEnvironment(nodeEnv);
  if (!isAppEnvironment(requested)) {
    throw new Error('APP_ENV must be development, test, staging, or production');
  }
  const expected = requested === 'staging' || requested === 'production' ? 'production' : requested;
  if (nodeEnv !== expected) {
    throw new Error(`APP_ENV=${requested} requires NODE_ENV=${expected}`);
  }
  return requested;
}

export function isStrictAppEnvironment(environment: AppEnvironment): environment is 'staging' | 'production' {
  return environment === 'staging' || environment === 'production';
}

export function shellIsStrict(source: { APP_ENV?: string; NODE_ENV?: string }): boolean {
  return source.APP_ENV === 'staging' || source.APP_ENV === 'production' || source.NODE_ENV === 'production';
}

export function isInsecureSecret(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized.length < 32) return true;
  if (/^(.)\1+$/.test(normalized)) return true;
  return insecureSecretMarkers.some((marker) => normalized.includes(marker));
}

export function isLoopbackHost(hostname: string): boolean {
  const name = hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
  return name === 'localhost' || name === '127.0.0.1' || name === '::1' || name === '0.0.0.0' || name.endsWith('.localhost');
}

export function isStagingHost(hostname: string): boolean {
  return hostnameLabels(hostname).some((label) => label === 'staging' || label.startsWith('staging-') || label.endsWith('-staging'));
}

export function isProductionHost(hostname: string): boolean {
  return hostnameLabels(hostname).some((label) => label === 'prod' || label === 'production' || label.startsWith('prod-') || label.endsWith('-prod'));
}

export function usesDevelopmentDatabase(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return databasePasswords(url).some((password) => developmentDatabasePasswords.has(password));
  } catch {
    return false;
  }
}

export function protectMigrationEnv(shell: MigrationEnv, current: MigrationEnv): MigrationEnv {
  if (!shellIsStrict(shell)) return { ...current };
  return {
    ...current,
    APP_ENV: shell.APP_ENV ?? current.APP_ENV,
    NODE_ENV: shell.NODE_ENV ?? current.NODE_ENV,
    DATABASE_URL: shell.DATABASE_URL,
    APP_DATABASE_URL: shell.APP_DATABASE_URL,
    APP_DB_PASSWORD: shell.APP_DB_PASSWORD,
  };
}

export function resolveMigrationDatabaseUrl(source: MigrationEnv): string {
  const environment = resolveAppEnvironment(source);
  const databaseUrl = blankToUndefined(source.DATABASE_URL);
  if (isStrictAppEnvironment(environment)) {
    assertStrictDatabase(environment, source);
    return databaseUrl ?? '';
  }
  if (!databaseUrl) {
    if (environment === 'development') {
      parseDatabaseIdentity(developmentDatabaseUrl, 'DATABASE_URL');
      return developmentDatabaseUrl;
    }
    throw new Error('DATABASE_URL is required');
  }
  parseDatabaseIdentity(databaseUrl, 'DATABASE_URL');
  return databaseUrl;
}

export function applyMigrationEnv(shell: MigrationEnv, current: MigrationEnv): string {
  const protectedEnv = protectMigrationEnv(shell, current);
  const url = resolveMigrationDatabaseUrl(protectedEnv);
  const strict = shellIsStrict(shell);
  current.DATABASE_URL = url;
  if (strict) {
    if (protectedEnv.APP_ENV) current.APP_ENV = protectedEnv.APP_ENV;
    else delete current.APP_ENV;
    if (protectedEnv.NODE_ENV) current.NODE_ENV = protectedEnv.NODE_ENV;
    if (protectedEnv.APP_DATABASE_URL) current.APP_DATABASE_URL = protectedEnv.APP_DATABASE_URL;
    else delete current.APP_DATABASE_URL;
    if (protectedEnv.APP_DB_PASSWORD) current.APP_DB_PASSWORD = protectedEnv.APP_DB_PASSWORD;
    else delete current.APP_DB_PASSWORD;
  }
  return url;
}

export function assertStrictDatabase(environment: 'staging' | 'production', source: MigrationEnv): void {
  const owner = parseDatabaseIdentity(source.DATABASE_URL, 'DATABASE_URL');
  const app = parseDatabaseIdentity(source.APP_DATABASE_URL, 'APP_DATABASE_URL');
  if (owner.name !== app.name || owner.host !== app.host || owner.port !== app.port) {
    throw new Error('DATABASE_URL and APP_DATABASE_URL must identify the same database');
  }
  if (!owner.user || !app.user) {
    throw new Error('DATABASE_URL and APP_DATABASE_URL must name their database users');
  }
  const label = environment === 'staging' ? 'Staging' : 'Production';
  if (
    usesDevelopmentDatabase(source.DATABASE_URL) ||
    usesDevelopmentDatabase(source.APP_DATABASE_URL) ||
    source.APP_DB_PASSWORD === 'wasli' ||
    source.APP_DB_PASSWORD === 'wasli_app'
  ) {
    throw new Error(`${label} cannot use development database credentials`);
  }
  if (!source.APP_DB_PASSWORD?.trim()) {
    throw new Error('APP_DB_PASSWORD is required');
  }
  if (forbiddenDatabaseNames.has(owner.name)) {
    throw new Error(`${label} cannot use database ${owner.name}`);
  }
  const stagingName = /(^|_)staging($|_)/.test(owner.name);
  const productionName = /(^|_)prod($|_)/.test(owner.name) || /(^|_)production($|_)/.test(owner.name);
  if (environment === 'staging' && (!stagingName || productionName)) {
    throw new Error('Staging requires a dedicated staging database');
  }
  if (environment === 'production' && stagingName) {
    throw new Error('Production cannot use a staging database');
  }
  assertRemoteDatabaseTls(source.DATABASE_URL, owner.host, 'DATABASE_URL');
  assertRemoteDatabaseTls(source.APP_DATABASE_URL, app.host, 'APP_DATABASE_URL');
  if (!isExactLoopbackHost(owner.host) && customCaPath(source.DATABASE_URL) !== customCaPath(source.APP_DATABASE_URL)) {
    throw new Error('DATABASE_URL and APP_DATABASE_URL must use the same custom CA');
  }
}

export function migrationDatasourceUrl(source: MigrationEnv): string {
  const url = resolveMigrationDatabaseUrl(source);
  const environment = resolveAppEnvironment(source);
  if (!isStrictAppEnvironment(environment)) return url;
  if (isExactLoopbackHost(parseDatabaseIdentity(url, 'DATABASE_URL').host)) return url;
  return quaintVerifiedMigrationUrl(url);
}

export function parseDatabaseIdentity(url: string | undefined, label: string): DatabaseIdentity {
  const value = blankToUndefined(url);
  if (!value) throw new Error(`${label} is required`);
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${label} must identify one database`);
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(`${label} must identify one database`);
  }
  rejectConnectionOverrides(parsed, label);
  let user = '';
  let name = '';
  try {
    user = decodeURIComponent(parsed.username);
    name = decodeURI(parsed.pathname.replace(/^\//, ''));
  } catch {
    throw new Error(`${label} must identify one database`);
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`${label} must identify one database`);
  }
  const host = normalizeDatabaseHost(parsed.hostname);
  if (!host || host.includes(',') || host.includes('/') || /\s/.test(host)) {
    throw new Error(`${label} must identify one database`);
  }
  const port = parsed.port || '5432';
  if (!/^[0-9]+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error(`${label} must identify one database`);
  }
  return { name, host, port, user };
}

export function originShapeError(value: string, strictHttps: boolean, name: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return `${name} must be an origin`;
  }
  const local = isLoopbackHost(url.hostname);
  const pathless = url.pathname === '/' || url.pathname === '';
  if (url.username || url.password || url.search || url.hash || !pathless) {
    return `${name} must be an origin without a path`;
  }
  if (url.protocol === 'http:' && (!local || strictHttps)) return `${name} must be https`;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return `${name} must be http or https`;
  return null;
}

export function publicOriginError(value: string | undefined, environment: AppEnvironment, name: string, required: boolean): string | null {
  if (!value) return required ? `${name} is required` : null;
  const strict = isStrictAppEnvironment(environment);
  const shape = originShapeError(value, strict, name);
  if (shape) return shape;
  const hostname = new URL(value).hostname;
  if (strict && isLoopbackHost(hostname)) return `${name} cannot use a loopback host`;
  if (environment === 'staging' && (!isStagingHost(hostname) || isProductionHost(hostname))) {
    return `${name} must be an https staging origin`;
  }
  if (environment === 'production' && isStagingHost(hostname)) return `${name} must not use a staging origin`;
  return null;
}

export function corsOriginError(value: string, environment: AppEnvironment): string | null {
  if (!isStrictAppEnvironment(environment)) return null;
  const origins = value.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (origins.length === 0) return 'CORS_ORIGINS is required';
  for (const origin of origins) {
    const error = publicOriginError(origin, environment, 'CORS_ORIGINS', true);
    if (error) return error;
  }
  return null;
}

export function parseRedisEndpoint(value: string): RedisEndpoint {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('REDIS_URL must be a redis URL');
  }
  if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') throw new Error('REDIS_URL must use redis or rediss');
  rejectConnectionOverrides(url, 'REDIS_URL');
  const host = normalizeRedisHost(url.hostname);
  if (!host || host.includes(',') || host.includes('/') || /\s/.test(host)) throw new Error('REDIS_URL must include a host');
  const port = url.port ? Number(url.port) : url.protocol === 'rediss:' ? 6380 : 6379;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('REDIS_URL must include a host');
  return { protocol: url.protocol, host, port, tls: url.protocol === 'rediss:' };
}

export function isExactLoopbackHost(hostname: string): boolean {
  const host = normalizeRedisHost(hostname);
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export function redisUrlError(value: string | undefined, strict: boolean): string | null {
  if (!value) return 'REDIS_URL is required when login rate limiting uses redis';
  try {
    const endpoint = parseRedisEndpoint(value);
    if (strict && !endpoint.tls && !isExactLoopbackHost(endpoint.host)) return 'Remote Redis requires rediss://';
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'REDIS_URL must be a redis URL';
  }
}

export function turnstileHostError(
  value: string | undefined,
  environment: AppEnvironment,
  secretSet: boolean,
  requiredHosts: string[],
): string | null {
  const strict = isStrictAppEnvironment(environment);
  if (!value) {
    if (environment === 'staging' || (strict && secretSet)) {
      return 'TURNSTILE_ALLOWED_HOSTNAMES is required when Turnstile is configured';
    }
    return null;
  }
  const names = value.split(',').map((name) => name.trim().toLowerCase()).filter(Boolean);
  if (names.length === 0 || names.some((name) => name.length > 253 || !/^[a-z0-9.-]+$/.test(name) || name.includes('..'))) {
    return 'TURNSTILE_ALLOWED_HOSTNAMES must be a comma-separated host list';
  }
  if (strict && names.some((name) => isLoopbackHost(name))) {
    return 'TURNSTILE_ALLOWED_HOSTNAMES cannot include localhost in staging or production';
  }
  if (environment === 'staging' && names.some((name) => !isStagingHost(name) || isProductionHost(name))) {
    return 'TURNSTILE_ALLOWED_HOSTNAMES must list staging hostnames';
  }
  if (environment === 'staging' && requiredHosts.some((host) => !names.includes(host.toLowerCase()))) {
    return 'TURNSTILE_ALLOWED_HOSTNAMES must include every staging origin';
  }
  return null;
}

export function originHostname(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function integrationConfiguration(source: {
  SMTP_HOST?: string;
  SMTP_PORT?: number | string;
  SMTP_USER?: string;
  SMTP_PASSWORD?: string;
  SMTP_FROM?: string;
  EMAIL_VERIFICATION_ORIGIN?: string;
  PASSWORD_RESET_ORIGIN?: string;
  INVITATION_DELIVERY_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_ALLOWED_HOSTNAMES?: string;
}): { smtp: 'configured' | 'unconfigured'; captcha: 'configured' | 'unconfigured' } {
  const smtpValues = [
    source.SMTP_HOST,
    source.SMTP_PORT,
    source.SMTP_USER,
    source.SMTP_PASSWORD,
    source.SMTP_FROM,
    source.EMAIL_VERIFICATION_ORIGIN,
    source.PASSWORD_RESET_ORIGIN,
    source.INVITATION_DELIVERY_KEY,
  ];
  const smtp = smtpValues.every((value) => value !== undefined && String(value).trim() !== '') ? 'configured' : 'unconfigured';
  const captcha = source.TURNSTILE_SECRET_KEY?.trim() && source.TURNSTILE_ALLOWED_HOSTNAMES?.trim() ? 'configured' : 'unconfigured';
  return { smtp, captcha };
}

function hostnameLabels(hostname: string): string[] {
  return hostname.toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '').split('.').filter(Boolean);
}

function rejectConnectionOverrides(url: URL, label: string): void {
  const counts = new Map<string, number>();
  for (const [key] of url.searchParams.entries()) {
    const name = key.toLowerCase();
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  for (const [key, count] of counts) {
    if (!connectionOverrideKeys.has(key)) continue;
    if (count > 1) throw new Error(`${label} cannot include duplicate connection parameters`);
    throw new Error(`${label} cannot override the connection target`);
  }
}

function normalizeDatabaseHost(hostname: string): string {
  const host = hostname.trim().toLowerCase();
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

function normalizeRedisHost(hostname: string): string {
  const host = normalizeDatabaseHost(hostname).replace(/\.+$/, '');
  return host;
}

const verifiedSslMode = 'verify-full';
const tlsParameterNames = new Set(['ssl', 'sslmode', 'sslrootcert', 'sslaccept', 'uselibpqcompat', 'sslnegotiation']);

export function assertRemoteDatabaseVerification(url: string | undefined, label = 'DATABASE_URL'): void {
  const value = blankToUndefined(url);
  if (!value || remoteVerificationRejected(value)) {
    throw new Error(`${label} requires TLS certificate verification (sslmode=verify-full) for a remote database`);
  }
}

function assertRemoteDatabaseTls(url: string | undefined, host: string, label: string): void {
  if (isExactLoopbackHost(host)) return;
  assertRemoteDatabaseVerification(url, label);
}

function remoteVerificationRejected(url: string): boolean {
  try {
    return remoteDatabaseTlsError(new URL(url)) !== null;
  } catch {
    return true;
  }
}

function remoteDatabaseTlsError(url: URL): string | null {
  if (sslParameterCaseError(url)) return 'case';
  const modes = exactQueryValues(url, 'sslmode');
  if (modes.length !== 1 || modes[0] !== verifiedSslMode) return 'mode';
  if (exactQueryValues(url, 'ssl').length > 0) return 'ssl';
  if (exactQueryValues(url, 'uselibpqcompat').length > 0) return 'compat';
  const accept = exactQueryValues(url, 'sslaccept');
  if (accept.length > 1 || (accept[0] !== undefined && accept[0] !== 'strict')) return 'accept';
  const roots = exactQueryValues(url, 'sslrootcert');
  if (roots.length > 1) return 'ca';
  const root = roots[0];
  if (root !== undefined && (root.trim() === '' || root.includes('\0') || /[\r\n]/.test(root))) return 'ca';
  const negotiation = exactQueryValues(url, 'sslnegotiation');
  if (negotiation.length > 1) return 'negotiation';
  if (negotiation[0] !== undefined && negotiation[0] !== 'postgres' && negotiation[0] !== 'direct') return 'negotiation';
  return null;
}

function sslParameterCaseError(url: URL): boolean {
  for (const [key] of url.searchParams.entries()) {
    const name = key.toLowerCase();
    if (tlsParameterNames.has(name) && key !== name) return true;
  }
  return false;
}

function exactQueryValues(url: URL, name: string): string[] {
  const values: string[] = [];
  for (const [key, value] of url.searchParams.entries()) {
    if (key === name) values.push(value);
  }
  return values;
}

function customCaPath(url: string | undefined): string | undefined {
  const value = blankToUndefined(url);
  if (!value) return undefined;
  try {
    const roots = exactQueryValues(new URL(value), 'sslrootcert');
    return roots.length === 1 ? roots[0] : undefined;
  } catch {
    return undefined;
  }
}

// The installed schema engine (Prisma 7.10.1 / quaint) only honors sslmode
// disable, prefer, and require. verify-full is ignored and the mode stays
// prefer, whose default certificate mode is accept_invalid_certs. prefer can
// also fall back to plaintext. require with sslaccept=strict is the verified
// mode that parser implements. It discards sslrootcert and keeps sslcert, so
// a custom CA is copied to sslcert. This URL is only for the migration engine.
// The node-pg application client keeps sslmode=verify-full.
function quaintVerifiedMigrationUrl(url: string): string {
  const parsed = new URL(url);
  if (remoteDatabaseTlsError(parsed)) {
    throw new Error('DATABASE_URL requires TLS certificate verification (sslmode=verify-full) for a remote database');
  }
  const root = exactQueryValues(parsed, 'sslrootcert')[0];
  parsed.searchParams.delete('sslmode');
  parsed.searchParams.set('sslmode', 'require');
  parsed.searchParams.delete('sslaccept');
  parsed.searchParams.set('sslaccept', 'strict');
  if (root) {
    parsed.searchParams.delete('sslcert');
    parsed.searchParams.set('sslcert', root);
  }
  return parsed.toString();
}

function databasePasswords(url: string): string[] {
  const parsed = new URL(url);
  const passwords: string[] = [];
  if (parsed.password) passwords.push(decodeURIComponent(parsed.password));
  for (const [key, value] of parsed.searchParams.entries()) {
    if (key.toLowerCase() === 'password' && value) passwords.push(value);
  }
  return passwords;
}

function blankToUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}
