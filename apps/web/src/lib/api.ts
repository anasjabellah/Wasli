import type { AccountProfile, AuthSession, StaffPickup } from '@wasli/shared';
import { commitPresentedRefresh, shareRefresh, type RefreshOutcome, type RefreshSettlement } from './session-refresh';

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export type Session = { accessToken: string; refreshToken: string; user: AccountProfile };

export function readSession(): Session | null {
  if (typeof window === 'undefined') return null;
  const accessToken = sessionStorage.getItem('wasli.access');
  const refreshToken = sessionStorage.getItem('wasli.refresh');
  const user = sessionStorage.getItem('wasli.user');
  if (!accessToken || !refreshToken || !user) return null;
  return { accessToken, refreshToken, user: JSON.parse(user) as AccountProfile };
}

export function writeSession(session: AuthSession): void {
  sessionStorage.setItem('wasli.access', session.accessToken);
  sessionStorage.setItem('wasli.refresh', session.refreshToken);
  sessionStorage.setItem('wasli.user', JSON.stringify(session.user));
}

export function clearSession(): void {
  sessionStorage.removeItem('wasli.access');
  sessionStorage.removeItem('wasli.refresh');
  sessionStorage.removeItem('wasli.user');
}

export function pathForRoles(roles: readonly string[]): string {
  if (roles.includes('PLATFORM_ADMIN')) return '/platform/centers';
  if (roles.includes('CENTER_ADMIN')) return '/app';
  if (roles.includes('RECEPTION') || roles.includes('TEACHER')) return '/app/pickups';
  if (roles.includes('PARENT')) return '/parent';
  return '/login';
}

let logoutInFlight: Promise<void> | null = null;

export function logoutSession(): Promise<void> {
  if (logoutInFlight) return logoutInFlight;
  logoutInFlight = revokeAndClear().finally(() => {
    logoutInFlight = null;
  });
  return logoutInFlight;
}

async function revokeAndClear(): Promise<void> {
  const session = readSession();
  if (session) {
    await send('/auth/logout', { method: 'POST', body: { refreshToken: session.refreshToken } }).catch(() => undefined);
  }
  clearSession();
}

export type ApiError = Error & {
  status?: number;
  code?: string;
  rejectionReason?: string | null;
  centerName?: string;
};

export class SessionExpiredError extends Error {
  readonly code = 'SESSION_EXPIRED';

  constructor() {
    super('Votre session a expiré. Connectez-vous à nouveau.');
    this.name = 'SessionExpiredError';
  }
}

export class SessionUnavailableError extends Error {
  readonly code = 'SESSION_UNAVAILABLE';

  constructor() {
    super('La session n’a pas pu être renouvelée. Réessayez.');
    this.name = 'SessionUnavailableError';
  }
}

function redirectToExpiredLogin(): void {
  if (typeof window === 'undefined' || typeof window.location?.assign !== 'function') return;
  if (window.location.pathname === '/login') return;
  window.location.assign('/login?expired=1');
}

function refreshFailure(error: unknown): RefreshSettlement {
  const status = error instanceof Error && 'status' in error ? (error as ApiError).status : undefined;
  if (status === 401 || status === 403) return { status: 'rejected' };
  return { status: 'unavailable' };
}

function refreshShared(): Promise<RefreshOutcome> {
  return shareRefresh(async () => {
    const current = readSession();
    if (!current) return { status: 'absent' };
    const presented = current.refreshToken;
    let settlement: RefreshSettlement;
    try {
      const refreshed = await send<AuthSession>('/auth/refresh', {
        method: 'POST',
        body: { refreshToken: presented },
      });
      settlement = refreshed.accessToken && refreshed.refreshToken && refreshed.user
        ? { status: 'rotated', session: refreshed }
        : { status: 'unavailable' };
    } catch (error) {
      settlement = refreshFailure(error);
    }
    const outcome = commitPresentedRefresh(presented, settlement, {
      read: readSession,
      write: writeSession,
      clear: clearSession,
    });
    if (outcome.status === 'rejected') redirectToExpiredLogin();
    return outcome;
  });
}

export function describeRequestError(caught: unknown, fallback: string, timeout: string): string {
  if (!(caught instanceof Error)) return fallback;
  if (caught.name === 'TimeoutError' || /timed out|timeout/i.test(caught.message)) return timeout;
  return caught.message || fallback;
}

function requestSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(15000);
  if (!signal || typeof AbortSignal.any !== 'function') return timeout;
  return AbortSignal.any([signal, timeout]);
}

async function send<T>(path: string, options: { method?: string; body?: unknown; token?: string | null; signal?: AbortSignal } = {}): Promise<T> {
  const response = await fetch(`${apiUrl}/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers: {
      accept: 'application/json',
      ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: requestSignal(options.signal),
  });
  const text = await response.text();
  let payload: T & { message?: string };
  try {
    payload = text ? (JSON.parse(text) as T & { message?: string }) : ({} as T & { message?: string });
  } catch {
    const failure = new Error('Invalid response') as ApiError;
    failure.status = response.status || 502;
    failure.code = 'SERVICE_UNAVAILABLE';
    throw failure;
  }
  if (!response.ok) {
    const body = payload as { message?: string; code?: string; rejectionReason?: string | null; centerName?: string };
    const failure = new Error(body.message ?? 'Request failed') as ApiError;
    failure.status = response.status;
    failure.code = body.code;
    failure.rejectionReason = body.rejectionReason;
    failure.centerName = body.centerName;
    throw failure;
  }
  return payload;
}

export async function login(identifier: string, password: string, turnstileToken: string): Promise<AuthSession> {
  return send<AuthSession>('/auth/login', { method: 'POST', body: { identifier, password, turnstileToken } });
}

export async function googleSignIn(credential: string, nonce?: string): Promise<AuthSession> {
  return send<AuthSession>('/auth/google', { method: 'POST', body: { credential, nonce } });
}

export async function linkGoogle(credential: string, nonce?: string): Promise<{ linked: true }> {
  return staffWrite('/auth/google/link', 'POST', { credential, nonce });
}

export async function registerParent(body: {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  confirmPassword: string;
}): Promise<{ status: 'registered' }> {
  return send('/auth/register/parent', { method: 'POST', body });
}

export async function registerParentWithGoogle(body: {
  firstName: string;
  lastName: string;
  phone?: string;
  credential: string;
  nonce?: string;
}): Promise<{ status: 'registered' }> {
  return send('/auth/google/register/parent', { method: 'POST', body });
}

export async function forgotPassword(email: string): Promise<{ status: 'accepted' }> {
  return send('/auth/password/forgot', { method: 'POST', body: { email } });
}

export async function resetPassword(body: { token: string; password: string; confirmPassword: string }): Promise<{ status: 'reset' }> {
  return send('/auth/password/reset', { method: 'POST', body });
}

export async function previewInvitation(token: string): Promise<{ centerName: string; role: 'PARENT' | 'TEACHER' | 'RECEPTION' }> {
  return send('/auth/invitations/preview', { method: 'POST', body: { token } });
}

export async function acceptInvitation(body: { token: string; password: string; confirmPassword: string }): Promise<{ status: 'active' }> {
  return send('/auth/invitations/accept', { method: 'POST', body });
}

export async function registerCenter(body: {
  centerName: string;
  centerEmail: string;
  centerPhone: string;
  city: string;
  addressLine?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  password: string;
  confirmPassword: string;
  acceptTerms: true;
  turnstileToken: string;
}): Promise<{ status: 'accepted' }> {
  return send('/centers/registrations', { method: 'POST', body });
}

export async function verifyCenterRegistration(token: string): Promise<{ status: 'PENDING_APPROVAL' }> {
  return send('/centers/registrations/verify', { method: 'POST', body: { token } });
}

export async function resendCenterRegistration(email: string, turnstileToken: string): Promise<{ status: 'accepted' }> {
  return send('/centers/registrations/resend', { method: 'POST', body: { email, turnstileToken } });
}

export async function staffGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return authorized<T>(path, 'GET', undefined, signal);
}

export async function staffWrite<T>(path: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): Promise<T> {
  return authorized<T>(path, method, body);
}

function isUnauthorized(error: unknown): boolean {
  return error instanceof Error && (error as ApiError).status === 401;
}

async function authorized<T>(path: string, method: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const session = readSession();
  if (!session) throw new Error('Connectez-vous.');
  try {
    return await send<T>(path, { method, token: session.accessToken, body, signal });
  } catch (error) {
    if (!isUnauthorized(error)) throw error;
    const outcome = await refreshShared();
    if (outcome.status === 'ready') return send<T>(path, { method, token: outcome.accessToken, body, signal });
    if (outcome.status === 'rejected') throw new SessionExpiredError();
    if (outcome.status === 'unavailable') throw new SessionUnavailableError();
    throw error;
  }
}

export async function staffPost<T>(path: string, body?: unknown): Promise<T> {
  return authorized<T>(path, 'POST', body ?? {});
}

export type { StaffPickup };
