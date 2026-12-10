export const maxInvitationAttempts = 5;

export type InvitationFailureReason = 'NOT_CONFIGURED' | 'ORIGIN' | 'RECIPIENT' | 'PROVIDER' | 'TIMEOUT' | 'DECRYPT_FAILED';

export function invitationBackoff(attemptCount: number, now: Date): Date {
  const seconds = Math.min(60 * 60, 15 * 2 ** Math.max(0, attemptCount - 1));
  return new Date(now.getTime() + seconds * 1000);
}

// NOT_CONFIGURED and ORIGIN stay retryable without burning the ciphertext: SMTP may be configured later.
// DECRYPT_FAILED is held for the same reason and is never discarded.
// RECIPIENT is permanent. Other SMTP errors become permanent after the shared five-attempt cap.
export function invitationFailureDisposition(
  reason: InvitationFailureReason,
  attemptCount: number,
): 'hold' | 'retry' | 'permanent' {
  if (reason === 'DECRYPT_FAILED' || reason === 'NOT_CONFIGURED' || reason === 'ORIGIN') return 'hold';
  if (reason === 'RECIPIENT' || attemptCount >= maxInvitationAttempts) return 'permanent';
  return 'retry';
}

export function invitationMessageId(invitationId: string): string {
  return `<${invitationId}@wasli.invite>`;
}
