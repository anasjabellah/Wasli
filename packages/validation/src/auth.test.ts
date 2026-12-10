import { describe, expect, it } from 'vitest';
import { forgotPasswordSchema, googleCredentialSchema, isAllowedReturnPath, loginSchema, registerParentSchema } from './auth.js';
import { createPickupRequestSchema } from './parent-pickup.js';

describe('parent request schemas', () => {
  it('rejects a short password and a student id that is not a UUID', () => {
    expect(loginSchema.safeParse({ identifier: 'parent@example.com', password: 'short' }).success).toBe(
      false,
    );
    expect(createPickupRequestSchema.safeParse({ studentId: 'student-1' }).success).toBe(false);
  });

  it('rejects privileged registration fields, unknown emails, and open redirects', () => {
    expect(registerParentSchema.safeParse({
      firstName: 'Salma',
      lastName: 'Bennani',
      email: 'parent@example.com',
      password: 'Correct-horse-1',
      confirmPassword: 'Correct-horse-1',
      role: 'PLATFORM_ADMIN',
      centerId: 'center-1',
    }).success).toBe(false);
    expect(forgotPasswordSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
    expect(googleCredentialSchema.safeParse({ credential: 'x'.repeat(20), returnTo: 'https://evil.example' }).success).toBe(false);
    expect(isAllowedReturnPath('/login')).toBe(true);
    expect(isAllowedReturnPath('//evil.example')).toBe(false);
  });
});
