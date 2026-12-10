import { createPublicKey, createVerify, type JsonWebKey } from 'node:crypto';

const issuers = new Set(['https://accounts.google.com', 'accounts.google.com']);
const certificatesUrl = 'https://www.googleapis.com/oauth2/v3/certs';

export class GoogleTokenError extends Error {
  constructor(readonly reason: 'MALFORMED' | 'ALGORITHM' | 'SIGNATURE' | 'ISSUER' | 'AUDIENCE' | 'EXPIRED' | 'UNVERIFIED_EMAIL' | 'SUBJECT' | 'EMAIL' | 'UNKNOWN_KEY' | 'KEYS_UNAVAILABLE' | 'NOT_CONFIGURED' | 'STATE') {
    super('GOOGLE_IDENTITY_REJECTED');
  }
}

export type GoogleIdentityClaims = {
  subject: string;
  email: string;
  emailVerified: true;
  nonce?: string;
};

type CertificateResponse = {
  ok: boolean;
  json(): Promise<{ keys?: JsonWebKey[] }>;
};

export async function verifyGoogleIdToken(
  token: string,
  audience: string,
  fetchImpl: (url: string) => Promise<CertificateResponse> = fetch,
  now = Date.now(),
): Promise<GoogleIdentityClaims> {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) throw new GoogleTokenError('MALFORMED');
  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as { alg?: string; kid?: string };
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new GoogleTokenError('MALFORMED');
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length === 0) {
    throw new GoogleTokenError('ALGORITHM');
  }
  const response = await fetchImpl(certificatesUrl).catch(() => {
    throw new GoogleTokenError('KEYS_UNAVAILABLE');
  });
  if (!response.ok) throw new GoogleTokenError('KEYS_UNAVAILABLE');
  const jwks = await response.json();
  const jwk = jwks.keys?.find((key) => key.kid === header.kid);
  if (!jwk) throw new GoogleTokenError('UNKNOWN_KEY');
  const key = createPublicKey({ key: jwk, format: 'jwk' });
  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${parts[0]}.${parts[1]}`);
  verifier.end();
  let valid = false;
  try {
    valid = verifier.verify(key, Buffer.from(parts[2], 'base64url'));
  } catch {
    valid = false;
  }
  if (!valid) throw new GoogleTokenError('SIGNATURE');
  if (typeof payload.iss !== 'string' || !issuers.has(payload.iss)) throw new GoogleTokenError('ISSUER');
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(audience)) throw new GoogleTokenError('AUDIENCE');
  if (typeof payload.exp !== 'number' || payload.exp * 1000 <= now) throw new GoogleTokenError('EXPIRED');
  if (payload.email_verified !== true) throw new GoogleTokenError('UNVERIFIED_EMAIL');
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) throw new GoogleTokenError('SUBJECT');
  if (typeof payload.email !== 'string' || !payload.email.includes('@')) throw new GoogleTokenError('EMAIL');
  return {
    subject: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: true,
    ...(typeof payload.nonce === 'string' ? { nonce: payload.nonce } : {}),
  };
}

export function assertGoogleNonce(claims: GoogleIdentityClaims, nonce: string | undefined): void {
  if (nonce === undefined) return;
  if (!claims.nonce || claims.nonce !== nonce) throw new GoogleTokenError('STATE');
}
