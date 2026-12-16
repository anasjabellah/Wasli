export type LoginIdentifier = { kind: 'email'; email: string } | { kind: 'phone'; phone: string };

export function loginIdentifier(value: string): LoginIdentifier | null {
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 160) return null;
  if (trimmed.includes('@')) return { kind: 'email', email: trimmed.toLowerCase() };
  const phone = trimmed.replace(/[\s()-]/g, '');
  if (phone.length < 3 || phone.length > 30) return null;
  return { kind: 'phone', phone };
}
