import { createHash } from 'node:crypto';

export const QA_NAMESPACE = 'wasli-qa-synthetic-v1';
export const QA_CENTER_SLUG = 'wasli-qa-synthetic';
export const QA_EMAIL_DOMAIN = 'qa-synthetic.wasli.test';
export const QA_ADMIN_EMAIL = `admin@${QA_EMAIL_DOMAIN}`;
export const QA_PASSWORD = 'Qa-Synthetic-Center-1';
export const QA_TIME_ZONE = 'Africa/Casablanca';

const PROTECTED_EMAILS = [
  'admin.dev@wasli.local',
  'teacher.dev@wasli.local',
  'parent.dev@wasli.local',
  'reception.dev@wasli.local',
  'platform.dev@wasli.local',
] as const;

export const protectedFixtureEmails: readonly string[] = PROTECTED_EMAILS;

export function stableId(key: string): string {
  const bytes = Buffer.from(createHash('sha256').update(`${QA_NAMESPACE}:${key}`).digest().subarray(0, 16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function qaEmail(local: string): string {
  return `${local}@${QA_EMAIL_DOMAIN}`;
}

export const qaCenterId = stableId('center');
