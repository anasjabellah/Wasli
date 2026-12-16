import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthSession } from '@wasli/shared';
import { login, logoutSession, readSession, staffGet, staffPost, writeSession, SessionExpiredError, SessionUnavailableError } from './api';
import { commitPresentedRefresh, resetSharedRefresh } from './session-refresh';

const user = {
  id: 'user-1',
  email: 'admin@example.com',
  firstName: 'Nadia',
  lastName: 'Alaoui',
  phone: null,
  locale: 'fr' as const,
  roles: ['CENTER_ADMIN' as const],
};

function session(accessToken: string, refreshToken: string): AuthSession {
  return {
    accessToken,
    accessTokenExpiresAt: '2026-12-08T16:00:00.000Z',
    refreshToken,
    refreshTokenExpiresAt: '2027-01-08T16:00:00.000Z',
    user,
  };
}

function installBrowser(): void {
  const store = new Map<string, string>();
  const assign = vi.fn();
  vi.stubGlobal('window', { location: { pathname: '/app/students', search: '', assign } });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function headerToken(init?: RequestInit): string | null {
  const headers = new Headers(init?.headers);
  const authorization = headers.get('authorization');
  return authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
}

afterEach(() => {
  resetSharedRefresh();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('session lifecycle', () => {
  it('logs in and calls a protected page with the issued access token', async () => {
    installBrowser();
    const issued = session('access-1', 'refresh-1');
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/login')) return json(200, issued);
      expect(headerToken(init)).toBe('access-1');
      return json(200, { items: ['student'] });
    });
    vi.stubGlobal('fetch', fetchMock);

    writeSession(await login('admin@example.com', 'secret', 'test-pass'));
    await expect(staffGet('/directory/students')).resolves.toEqual({ items: ['student'] });
    expect(readSession()?.refreshToken).toBe('refresh-1');
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/auth/refresh'))).toBe(false);
  });

  it('refreshes an expired access token and retries the original request once', async () => {
    installBrowser();
    writeSession(session('access-old', 'refresh-old'));
    const rotated = session('access-new', 'refresh-new');
    let studentCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        expect(JSON.parse(String(init?.body))).toMatchObject({ refreshToken: 'refresh-old' });
        return json(200, rotated);
      }
      studentCalls += 1;
      if (headerToken(init) === 'access-old') return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
      expect(headerToken(init)).toBe('access-new');
      return json(200, { items: ['kept'] });
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(staffGet('/directory/students')).resolves.toEqual({ items: ['kept'] });
    expect(studentCalls).toBe(2);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/auth/refresh'))).toHaveLength(1);
    expect(readSession()?.accessToken).toBe('access-new');
    expect(readSession()?.refreshToken).toBe('refresh-new');
  });

  it('uses one refresh for simultaneous protected requests', async () => {
    installBrowser();
    writeSession(session('access-old', 'refresh-old'));
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    let refreshCalls = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        await hold;
        return json(200, session('access-new', 'refresh-new'));
      }
      if (headerToken(init) === 'access-old') return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
      return json(200, { path: url });
    }));

    const students = staffGet('/directory/students');
    const classes = staffGet('/directory/classes');
    await vi.waitFor(() => expect(refreshCalls).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(refreshCalls).toBe(1);
    release();
    await expect(Promise.all([students, classes])).resolves.toEqual([
      { path: expect.stringContaining('/directory/students') },
      { path: expect.stringContaining('/directory/classes') },
    ]);
    expect(readSession()?.refreshToken).toBe('refresh-new');
  });

  it('stores the rotated refresh token and presents it on the next refresh', async () => {
    installBrowser();
    writeSession(session('access-1', 'refresh-1'));
    const presented: string[] = [];
    let generation = 1;
    let live = '';
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        const body = JSON.parse(String(init?.body)) as { refreshToken: string };
        presented.push(body.refreshToken);
        generation += 1;
        live = `access-${generation}`;
        return json(200, session(live, `refresh-${generation}`));
      }
      if (headerToken(init) === live) {
        live = '';
        return json(200, { ok: true });
      }
      return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
    });

    await staffGet('/directory/students');
    await staffGet('/directory/parents');
    expect(presented).toEqual(['refresh-1', 'refresh-2']);
    expect(readSession()?.refreshToken).toBe('refresh-3');
  });

  it('ignores an older refresh response after a newer rotation was stored', async () => {
    installBrowser();
    writeSession(session('access-old', 'refresh-old'));
    let refreshStarted = 0;
    let release: (next: AuthSession) => void = () => undefined;
    const held = new Promise<AuthSession>((resolve) => { release = resolve; });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshStarted += 1;
        return json(200, await held);
      }
      if (headerToken(init) === 'access-current') return json(200, { items: ['current'] });
      return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
    });

    const pending = staffGet('/directory/students');
    await vi.waitFor(() => expect(refreshStarted).toBe(1));
    writeSession(session('access-current', 'refresh-current'));
    release(session('access-stale', 'refresh-stale'));

    await expect(pending).resolves.toEqual({ items: ['current'] });
    expect(readSession()?.refreshToken).toBe('refresh-current');
    expect(readSession()?.accessToken).toBe('access-current');
  });

  it('clears credentials and redirects when the refresh token is rejected', async () => {
    installBrowser();
    writeSession(session('access-old', 'refresh-revoked'));
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
      return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
    });

    await expect(staffGet('/directory/students')).rejects.toBeInstanceOf(SessionExpiredError);
    expect(readSession()).toBeNull();
    expect(window.location.assign).toHaveBeenCalledWith('/login?expired=1');
  });

  it('keeps the session when refresh times out', async () => {
    installBrowser();
    writeSession(session('access-old', 'refresh-old'));
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        const timeout = new Error('The operation was aborted due to timeout');
        timeout.name = 'TimeoutError';
        throw timeout;
      }
      return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
    });

    await expect(staffGet('/directory/students')).rejects.toBeInstanceOf(SessionUnavailableError);
    expect(readSession()?.refreshToken).toBe('refresh-old');
    expect(window.location.assign).not.toHaveBeenCalled();
  });

  it('keeps the session when refresh returns 500', async () => {
    installBrowser();
    writeSession(session('access-old', 'refresh-old'));
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) return json(500, { message: 'Internal server error' });
      return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
    });

    const error = await staffGet('/directory/students').then(() => null, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(SessionUnavailableError);
    expect(readSession()?.accessToken).toBe('access-old');
    expect(window.location.assign).not.toHaveBeenCalled();
  });

  it('does not refresh again when the retried request is unauthorized', async () => {
    installBrowser();
    writeSession(session('access-old', 'refresh-old'));
    let refreshCalls = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return json(200, session('access-new', 'refresh-new'));
      }
      return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
    });

    await expect(staffPost('/directory/students', { firstName: 'Amina' })).rejects.toMatchObject({ status: 401 });
    expect(refreshCalls).toBe(1);
    expect(readSession()?.refreshToken).toBe('refresh-new');
    expect(window.location.assign).not.toHaveBeenCalled();
  });

  it('clears the local session on logout and does not keep a revoked session', async () => {
    installBrowser();
    writeSession(session('access-1', 'refresh-1'));
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/logout')) return new Response(null, { status: 204 });
      return json(401, { code: 'SESSION_EXPIRED', message: 'Session expirée.' });
    }));

    await logoutSession();
    expect(readSession()).toBeNull();
    await expect(staffGet('/directory/students')).rejects.toThrow('Connectez-vous.');
  });

  it('keeps the same session while moving between protected pages', async () => {
    installBrowser();
    writeSession(session('access-1', 'refresh-1'));
    const paths: string[] = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(headerToken(init)).toBe('access-1');
      paths.push(String(input));
      return json(200, { ok: true });
    });

    for (const path of ['/directory/students', '/directory/parents', '/directory/teachers', '/directory/classes', '/rooms', '/schedules']) {
      await expect(staffGet(path)).resolves.toEqual({ ok: true });
    }
    expect(paths).toHaveLength(6);
    expect(paths.some((path) => path.includes('/auth/refresh'))).toBe(false);
    expect(readSession()?.refreshToken).toBe('refresh-1');
  });

  it('does not let a rejected older refresh erase a newer session', () => {
    installBrowser();
    const store = {
      current: session('access-new', 'refresh-new'),
      read: () => store.current,
      write: (next: AuthSession) => { store.current = next; },
      clear: () => { store.current = null as unknown as AuthSession; },
    };
    const outcome = commitPresentedRefresh('refresh-old', { status: 'rejected' }, {
      read: () => store.current,
      write: store.write,
      clear: () => { store.current = null as unknown as AuthSession; },
    });
    expect(outcome).toEqual({ status: 'ready', accessToken: 'access-new' });
    expect(store.current.refreshToken).toBe('refresh-new');
  });
});
