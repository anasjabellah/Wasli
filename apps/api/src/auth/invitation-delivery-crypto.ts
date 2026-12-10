import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const keyPattern = /^[A-Za-z0-9+/]{43}=$/;

export class InvitationCipherError extends Error {
  constructor(readonly reason: 'DECRYPT_FAILED') {
    super('INVITATION_CIPHER_FAILED');
  }
}

export function parseInvitationDeliveryKey(value: string | undefined): Buffer | null {
  if (!value || !keyPattern.test(value)) return null;
  const key = Buffer.from(value, 'base64');
  return key.length === 32 ? key : null;
}

export function sealInvitationToken(token: string, key: Buffer, invitationId: string): { ciphertext: Buffer; nonce: Buffer } {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(invitationId, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return { nonce, ciphertext: Buffer.concat([encrypted, cipher.getAuthTag()]) };
}

export function openInvitationToken(
  payload: { ciphertext: Buffer; nonce: Buffer },
  key: Buffer,
  invitationId: string,
): string {
  if (payload.nonce.length !== 12 || payload.ciphertext.length < 17) throw new InvitationCipherError('DECRYPT_FAILED');
  const tag = payload.ciphertext.subarray(payload.ciphertext.length - 16);
  const encrypted = payload.ciphertext.subarray(0, payload.ciphertext.length - 16);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, payload.nonce);
    decipher.setAAD(Buffer.from(invitationId, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    throw new InvitationCipherError('DECRYPT_FAILED');
  }
}
