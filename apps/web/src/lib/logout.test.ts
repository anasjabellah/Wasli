import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logoutSession, readSession, writeSession } from './api';

const session = {
  accessToken: 'access-token',
  accessTokenExpiresAt: '2026-12-03T00:00:00.000Z',
  refreshToken: 'refresh-token',
  refreshTokenExpiresAt: '2026-12-03T00:00:00.000Z',
  user: {
    id: 'user-1',
    email: 'platform@example.com',
    firstName: 'Sara',
    lastName: 'Alami',
    phone: null,
    locale: 'fr' as const,
    roles: ['PLATFORM_ADMIN' as const],
  },
};

function installBrowser(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {});
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('logoutSession', () => {
  it('revokes the refresh token once and then clears the local session', async () => {
    installBrowser();
    writeSession(session);
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    const first = logoutSession();
    const second = logoutSession();
    await Promise.all([first, second]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/auth/logout');
    expect(String(init.body)).toContain('refresh-token');
    expect(readSession()).toBeNull();
  });

  it('clears the local session when the API is unavailable', async () => {
    installBrowser();
    writeSession(session);
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));

    await logoutSession();

    expect(readSession()).toBeNull();
  });

  it('routes platform, settings, app frame, and parent logout through logoutSession', () => {
    const files = [
      '../app/platform/centers/page.tsx',
      '../app/app/settings/page.tsx',
      '../components/app/frame.tsx',
      '../app/parent/page.tsx',
    ];
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8');
      expect(source).toContain('logoutSession()');
      expect(source).not.toContain('clearSession()');
    }
  });
});
