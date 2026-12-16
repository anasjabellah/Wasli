import {
  forgotPasswordSchema,
  loginSchema,
  passwordRejection,
  registerCenterSchema,
  registerParentSchema,
  resetPasswordSchema,
} from '@wasli/validation';
import type { ApiError } from './api';

export type FieldIssue = 'required' | 'email' | 'phone' | 'short' | 'long' | 'password' | 'mismatch';

export type AuthFailure =
  | 'credentials'
  | 'disabled'
  | 'pending'
  | 'rejected'
  | 'suspended'
  | 'email-in-use'
  | 'reset'
  | 'invitation'
  | 'google-missing'
  | 'google-conflict'
  | 'google-unverified'
  | 'google'
  | 'timeout'
  | 'captcha'
  | 'limited'
  | 'unavailable'
  | 'delivery'
  | 'failed';

const phoneCharacters = /^[\d\s()+-]+$/;

export function loginFieldIssues(identifier: string, password: string): { identifier?: FieldIssue; password?: FieldIssue } {
  const issues: { identifier?: FieldIssue; password?: FieldIssue } = {};
  const id = identifier.trim();
  if (!id) issues.identifier = 'required';
  else if (id.length > 160) issues.identifier = 'long';
  else if (id.length < 3) issues.identifier = 'short';
  else if (id.includes('@')) {
    if (!forgotPasswordSchema.safeParse({ email: id }).success) issues.identifier = 'email';
  } else if (!phoneCharacters.test(id)) issues.identifier = 'phone';
  const passwordIssue = secretIssue(password);
  if (passwordIssue) issues.password = passwordIssue;
  return issues;
}

export function parentFieldIssues(fields: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}): Partial<Record<'firstName' | 'lastName' | 'email' | 'phone' | 'password' | 'confirmPassword', FieldIssue>> {
  return {
    firstName: nameIssue(fields.firstName, 1, 80),
    lastName: nameIssue(fields.lastName, 1, 80),
    email: emailIssue(fields.email),
    phone: optionalPhoneIssue(fields.phone),
    password: secretIssue(fields.password),
    confirmPassword: confirmIssue(fields.password, fields.confirmPassword),
  };
}

export function parentPayload(fields: {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
}) {
  const phone = fields.phone.trim();
  return {
    firstName: fields.firstName.trim(),
    lastName: fields.lastName.trim(),
    email: fields.email.trim(),
    ...(phone ? { phone } : {}),
    password: fields.password,
    confirmPassword: fields.confirmPassword,
  };
}

export type CenterFields = {
  centerName: string;
  centerEmail: string;
  centerPhone: string;
  city: string;
  addressLine: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
  turnstileToken: string;
};

export function centerFieldIssues(fields: CenterFields): Partial<Record<keyof CenterFields, FieldIssue>> {
  const address = fields.addressLine.trim();
  return {
    centerName: nameIssue(fields.centerName, 2, 120),
    centerEmail: emailIssue(fields.centerEmail),
    centerPhone: requiredPhoneIssue(fields.centerPhone),
    city: nameIssue(fields.city, 2, 80),
    addressLine: address.length > 180 ? 'long' : undefined,
    firstName: nameIssue(fields.firstName, 1, 80),
    lastName: nameIssue(fields.lastName, 1, 80),
    email: emailIssue(fields.email),
    phone: optionalPhoneIssue(fields.phone),
    password: secretIssue(fields.password) ?? (passwordRejection(fields.password, fields.email.trim()) ? 'password' : undefined),
    confirmPassword: confirmIssue(fields.password, fields.confirmPassword),
    acceptedTerms: fields.acceptedTerms ? undefined : 'required',
  };
}

export function centerPayload(fields: CenterFields) {
  const address = fields.addressLine.trim();
  const phone = fields.phone.trim();
  return {
    centerName: fields.centerName.trim(),
    centerEmail: fields.centerEmail.trim(),
    centerPhone: fields.centerPhone.trim(),
    city: fields.city.trim(),
    ...(address ? { addressLine: address } : {}),
    firstName: fields.firstName.trim(),
    lastName: fields.lastName.trim(),
    email: fields.email.trim(),
    ...(phone ? { phone } : {}),
    password: fields.password,
    confirmPassword: fields.confirmPassword,
    acceptTerms: fields.acceptedTerms as true,
    turnstileToken: fields.turnstileToken,
  };
}

export function forgotFieldIssue(email: string): FieldIssue | undefined {
  return emailIssue(email);
}

export function resetFieldIssues(fields: { token: string; password: string; confirmPassword: string }): { token?: FieldIssue; password?: FieldIssue; confirmPassword?: FieldIssue } {
  const issues: { token?: FieldIssue; password?: FieldIssue; confirmPassword?: FieldIssue } = {};
  if (fields.token.trim().length < 20) issues.token = 'required';
  else if (fields.token.trim().length > 200) issues.token = 'long';
  const password = secretIssue(fields.password);
  if (password) issues.password = password;
  const confirm = confirmIssue(fields.password, fields.confirmPassword);
  if (confirm) issues.confirmPassword = confirm;
  return issues;
}

export function loginMatchesSchema(identifier: string, password: string): boolean {
  const clientOk = Object.keys(loginFieldIssues(identifier, password)).length === 0;
  const parsed = loginSchema.safeParse({ identifier, password, turnstileToken: 'widget' }).success;
  if (clientOk) return parsed;
  const id = identifier.trim();
  if (parsed && id.length >= 3 && id.length <= 160 && (id.includes('@') || !phoneCharacters.test(id))) return true;
  return !parsed;
}

export function parentMatchesSchema(fields: Parameters<typeof parentFieldIssues>[0]): boolean {
  const clientOk = Object.keys(compact(parentFieldIssues(fields))).length === 0;
  const parsed = registerParentSchema.safeParse(parentPayload(fields)).success;
  return clientOk ? parsed : !parsed;
}

export function centerMatchesSchema(fields: CenterFields): boolean {
  const clientOk = Object.keys(compact(centerFieldIssues(fields))).length === 0;
  const parsed = registerCenterSchema.safeParse(centerPayload(fields)).success;
  return clientOk ? parsed : !parsed;
}

export function forgotMatchesSchema(email: string): boolean {
  const issue = forgotFieldIssue(email);
  const parsed = forgotPasswordSchema.safeParse({ email }).success;
  return issue ? !parsed : parsed;
}

export function resetMatchesSchema(fields: { token: string; password: string; confirmPassword: string }): boolean {
  const clientOk = Object.keys(resetFieldIssues(fields)).length === 0;
  const parsed = resetPasswordSchema.safeParse({ token: fields.token.trim(), password: fields.password, confirmPassword: fields.confirmPassword }).success;
  return clientOk ? parsed : !parsed;
}

export function authFailureKind(caught: unknown): AuthFailure {
  if (!(caught instanceof Error)) return 'failed';
  if (caught.name === 'TimeoutError' || /timed out|timeout/i.test(caught.message)) return 'timeout';
  const code = (caught as ApiError).code;
  if (code === 'INVALID_CREDENTIALS') return 'credentials';
  if (code === 'ACCOUNT_DISABLED') return 'disabled';
  if (code === 'CENTER_PENDING') return 'pending';
  if (code === 'CENTER_REJECTED') return 'rejected';
  if (code === 'CENTER_SUSPENDED') return 'suspended';
  if (code === 'EMAIL_IN_USE') return 'email-in-use';
  if (code === 'INVALID_RESET_TOKEN') return 'reset';
  if (code === 'INVALID_INVITATION' || code === 'REGISTRATION_CLOSED') return 'invitation';
  if (code === 'GOOGLE_ACCOUNT_NOT_FOUND') return 'google-missing';
  if (code === 'GOOGLE_ACCOUNT_CONFLICT' || code === 'GOOGLE_ALREADY_LINKED') return 'google-conflict';
  if (code === 'GOOGLE_EMAIL_UNVERIFIED') return 'google-unverified';
  if (code === 'GOOGLE_IDENTITY_INVALID' || code === 'GOOGLE_STATE_MISMATCH' || code === 'GOOGLE_NOT_CONFIGURED' || code === 'GOOGLE_EMAIL_MISMATCH') return 'google';
  if (code === 'CAPTCHA_REQUIRED' || code === 'CAPTCHA_FAILED' || code === 'CAPTCHA_UNAVAILABLE') return 'captcha';
  if (code === 'LOGIN_LIMITED') return 'limited';
  if (code === 'RATE_LIMIT_UNAVAILABLE') return 'unavailable';
  if (code === 'REGISTRATION_UNAVAILABLE') return 'delivery';
  return 'failed';
}

export function compact<T extends Record<string, FieldIssue | undefined>>(issues: T): Partial<T> {
  return Object.fromEntries(Object.entries(issues).filter((entry) => entry[1])) as Partial<T>;
}

function nameIssue(value: string, min: number, max: number): FieldIssue | undefined {
  const length = value.trim().length;
  if (length === 0) return 'required';
  if (length < min) return 'short';
  if (length > max) return 'long';
  return undefined;
}

function emailIssue(value: string): FieldIssue | undefined {
  const length = value.trim().length;
  if (length === 0) return 'required';
  if (length > 160) return 'long';
  if (!forgotPasswordSchema.safeParse({ email: value }).success) return 'email';
  return undefined;
}

function requiredPhoneIssue(value: string): FieldIssue | undefined {
  const length = value.trim().length;
  if (length === 0) return 'required';
  if (length < 8) return 'phone';
  if (length > 30) return 'long';
  return undefined;
}

function optionalPhoneIssue(value: string): FieldIssue | undefined {
  if (value.trim().length === 0) return undefined;
  return requiredPhoneIssue(value);
}

function secretIssue(value: string): FieldIssue | undefined {
  if (value.length === 0) return 'required';
  if (value.length > 128) return 'long';
  if (value.length < 8) return 'password';
  return undefined;
}

function confirmIssue(password: string, confirm: string): FieldIssue | undefined {
  const own = secretIssue(confirm);
  if (own) return own;
  if (password !== confirm) return 'mismatch';
  return undefined;
}
