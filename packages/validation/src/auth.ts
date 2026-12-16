import { z } from 'zod';

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(160),
  password: z.string().min(8).max(128),
  turnstileToken: z.string().trim().min(1).max(2048),
});

export const refreshSessionSchema = z.object({
  refreshToken: z.string().min(20).max(500),
});

export const logoutSchema = refreshSessionSchema;

const email = z
  .string()
  .trim()
  .max(160)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Adresse e-mail invalide.')
  .transform((value) => value.toLowerCase());

const password = z.string().min(8).max(128);
const personName = z.string().trim().min(1).max(80);

export const registerParentSchema = z
  .object({
    firstName: personName,
    lastName: personName,
    email,
    phone: z.string().trim().min(8).max(30).optional(),
    password,
    confirmPassword: password,
  })
  .strict()
  .refine((value) => value.password === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Les mots de passe ne correspondent pas.',
  });

export const googleCredentialSchema = z
  .object({
    credential: z.string().min(20).max(8_000),
    nonce: z.string().min(8).max(128).optional(),
    returnTo: z
      .string()
      .max(200)
      .optional()
      .refine((value) => value === undefined || isAllowedReturnPath(value), 'Destination invalide.'),
  })
  .strict();

export const registerParentWithGoogleSchema = z
  .object({
    firstName: personName,
    lastName: personName,
    phone: z.string().trim().min(8).max(30).optional(),
    credential: z.string().min(20).max(8_000),
    nonce: z.string().min(8).max(128).optional(),
  })
  .strict();

export const forgotPasswordSchema = z.object({ email }).strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20).max(200),
    password,
    confirmPassword: password,
  })
  .strict()
  .refine((value) => value.password === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Les mots de passe ne correspondent pas.',
  });

export const acceptInvitationSchema = z
  .object({
    token: z.string().min(20).max(200),
    password,
    confirmPassword: password,
  })
  .strict()
  .refine((value) => value.password === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Les mots de passe ne correspondent pas.',
  });

export const invitationPreviewSchema = z
  .object({
    token: z.string().min(20).max(200),
  })
  .strict();

const returnPaths = new Set([
  '/login',
  '/register',
  '/register/parent',
  '/forgot-password',
  '/reset-password',
  '/invite',
  '/app',
  '/parent',
  '/platform/centers',
]);

export function isAllowedReturnPath(value: string): boolean {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('://')) return false;
  const path = value.split('?')[0]?.split('#')[0] ?? value;
  return returnPaths.has(path);
}

export type LoginPayload = z.infer<typeof loginSchema>;
export type RefreshSessionPayload = z.infer<typeof refreshSessionSchema>;
export type RegisterParentPayload = z.infer<typeof registerParentSchema>;
export type GoogleCredentialPayload = z.infer<typeof googleCredentialSchema>;
export type RegisterParentWithGooglePayload = z.infer<typeof registerParentWithGoogleSchema>;
export type ForgotPasswordPayload = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordPayload = z.infer<typeof resetPasswordSchema>;
export type AcceptInvitationPayload = z.infer<typeof acceptInvitationSchema>;
export type InvitationPreviewPayload = z.infer<typeof invitationPreviewSchema>;
