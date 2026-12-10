import { createSign, generateKeyPairSync, randomBytes, type JsonWebKey } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { assertGoogleNonce, verifyGoogleIdToken } from './google-token.js';

const audience = 'wasli-test-client.apps.googleusercontent.com';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = publicKey.export({ format: 'jwk' }) as JsonWebKey & { kid?: string };
jwk.kid = 'wasli-test-key';
jwk.alg = 'RS256';
jwk.use = 'sig';

function token(payload: Record<string, unknown>, kid = 'wasli-test-key', mutate?: (encoded: string) => string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid, typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createSign('RSA-SHA256').update(`${header}.${body}`).end().sign(privateKey).toString('base64url');
  const encoded = `${header}.${body}.${signature}`;
  return mutate ? mutate(encoded) : encoded;
}

function certificates(): (url: string) => Promise<{ ok: boolean; json: () => Promise<{ keys?: JsonWebKey[] }> }> {
  return async () => ({ ok: true, json: async () => ({ keys: [jwk] }) });
}

const now = 1_700_000_000_000;

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: 'https://accounts.google.com',
    aud: audience,
    sub: 'google-subject-1',
    email: 'Parent@Example.com',
    email_verified: true,
    exp: Math.floor(now / 1000) + 600,
    nonce: 'nonce-12345678',
    ...overrides,
  };
}

describe('Google identity tokens', () => {
  it('accepts a signed token for the configured audience', async () => {
    const identity = await verifyGoogleIdToken(token(claims()), audience, certificates(), now);
    expect(identity).toEqual({
      subject: 'google-subject-1',
      email: 'parent@example.com',
      emailVerified: true,
      nonce: 'nonce-12345678',
    });
  });

  it('rejects an invalid signature', async () => {
    const forged = token(claims(), 'wasli-test-key', (encoded) => `${encoded.slice(0, -4)}${randomBytes(3).toString('base64url')}`);
    await expect(verifyGoogleIdToken(forged, audience, certificates(), now)).rejects.toMatchObject({ reason: 'SIGNATURE' });
  });

  it('rejects the wrong audience, an expired token, and an unverified email', async () => {
    await expect(verifyGoogleIdToken(token(claims({ aud: 'other-client' })), audience, certificates(), now)).rejects.toMatchObject({ reason: 'AUDIENCE' });
    await expect(verifyGoogleIdToken(token(claims({ exp: Math.floor(now / 1000) - 10 })), audience, certificates(), now)).rejects.toMatchObject({ reason: 'EXPIRED' });
    await expect(verifyGoogleIdToken(token(claims({ email_verified: false })), audience, certificates(), now)).rejects.toMatchObject({ reason: 'UNVERIFIED_EMAIL' });
  });

  it('rejects a nonce that does not match the token', async () => {
    const identity = await verifyGoogleIdToken(token(claims()), audience, certificates(), now);
    expect(() => assertGoogleNonce(identity, 'other-nonce-value')).toThrowError(expect.objectContaining({ reason: 'STATE' }));
    expect(() => assertGoogleNonce(identity, identity.nonce)).not.toThrow();
  });
});
