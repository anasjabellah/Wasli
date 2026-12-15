export type HandoverRefusal = 'UNAVAILABLE' | 'REUSED' | 'EXPIRED' | 'LOCKED';

export function handoverRefusal(input: {
  status: string;
  verification: { verifiedAt: Date | null; expiresAt: Date; attemptCount: number } | null;
  maxAttempts: number;
  now: Date;
}): HandoverRefusal | null {
  const verification = input.verification;
  if (!verification) return 'UNAVAILABLE';
  if (verification.verifiedAt || input.status === 'HANDED_OVER') return 'REUSED';
  if (verification.expiresAt <= input.now) return 'EXPIRED';
  if (input.status !== 'READY') return 'UNAVAILABLE';
  if (verification.attemptCount >= input.maxAttempts) return 'LOCKED';
  return null;
}
