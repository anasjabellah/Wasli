import { z } from 'zod';
import { passwordRejection } from './password-policy.js';

const email = z
  .string()
  .trim()
  .max(160)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Adresse e-mail invalide.')
  .transform((value) => value.toLowerCase());
const phone = z.string().trim().min(8).max(30);
const personName = z.string().trim().min(1).max(80);

export const registerCenterSchema = z
  .object({
    centerName: z.string().trim().min(2).max(120),
    centerEmail: email,
    centerPhone: phone,
    city: z.string().trim().min(2).max(80),
    addressLine: z.string().trim().max(180).optional(),
    firstName: personName,
    lastName: personName,
    email,
    phone: phone.optional(),
    password: z.string().min(8).max(128),
    confirmPassword: z.string().min(8).max(128),
    acceptTerms: z.literal(true, { error: 'Acceptez les conditions et la confidentialité.' }),
    turnstileToken: z.string().trim().min(1).max(2048),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Les mots de passe ne correspondent pas.',
  })
  .refine((value) => passwordRejection(value.password, value.email) === null, {
    path: ['password'],
    message: 'Choisissez un mot de passe avec des lettres et un chiffre, différent des mots de passe courants.',
  });

export const verifyCenterRegistrationSchema = z.object({
  token: z.string().trim().min(20).max(200),
}).strict();

export const resendCenterRegistrationSchema = z.object({
  email,
  turnstileToken: z.string().trim().min(1).max(2048),
}).strict();

export const rejectCenterSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});

export type RegisterCenterPayload = z.infer<typeof registerCenterSchema>;
export type VerifyCenterRegistrationPayload = z.infer<typeof verifyCenterRegistrationSchema>;
export type ResendCenterRegistrationPayload = z.infer<typeof resendCenterRegistrationSchema>;
export type RejectCenterPayload = z.infer<typeof rejectCenterSchema>;
