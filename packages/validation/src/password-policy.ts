export const POLICY_VERSION = '2026-12-15';

const COMMON_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '11111111',
  '00000000',
  'password',
  'password1',
  'password12',
  'password123',
  'passw0rd',
  'qwerty123',
  'qwertyui',
  'azerty123',
  'azertyui',
  'iloveyou',
  'admin123',
  'admin1234',
  'welcome1',
  'letmein1',
  'changeme',
  'changeme1',
  'monkey123',
  'dragon123',
  'master123',
  'login123',
  'abc12345',
  'abcd1234',
  'test1234',
  'user1234',
  'wasli123',
  'wasli1234',
  'centre123',
  'maroc123',
  'casablanca',
  'rabat1234',
]);

export type PasswordRejection = 'length' | 'common' | 'weak';

export function passwordRejection(password: string, email?: string): PasswordRejection | null {
  if (password.length < 8 || password.length > 128) return 'length';
  const lowered = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lowered)) return 'common';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'weak';
  const local = email?.split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 3 && lowered.includes(local)) return 'common';
  return null;
}

export function passwordStrength(password: string, email?: string): 'weak' | 'medium' | 'strong' {
  if (passwordRejection(password, email)) return 'weak';
  if (password.length >= 12 && /[^A-Za-z0-9]/.test(password)) return 'strong';
  return 'medium';
}
