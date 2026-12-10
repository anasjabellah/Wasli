import type { AccountProfile, AuthSession } from '@wasli/shared';

export type RefreshSnapshot = {
  accessToken: string;
  refreshToken: string;
  user: AccountProfile;
};

export type RefreshSettlement =
  | { status: 'rotated'; session: AuthSession }
  | { status: 'rejected' }
  | { status: 'unavailable' };

export type RefreshOutcome =
  | { status: 'ready'; accessToken: string }
  | { status: 'rejected' }
  | { status: 'absent' }
  | { status: 'unavailable' };

type RefreshStore = {
  read: () => RefreshSnapshot | null;
  write: (session: AuthSession) => void;
  clear: () => void;
};

let inflight: Promise<RefreshOutcome> | null = null;

export function shareRefresh(task: () => Promise<RefreshOutcome>): Promise<RefreshOutcome> {
  if (inflight) return inflight;
  const pending = task().finally(() => {
    if (inflight === pending) inflight = null;
  });
  inflight = pending;
  return pending;
}

export function resetSharedRefresh(): void {
  inflight = null;
}

export function commitPresentedRefresh(
  presentedRefreshToken: string,
  settlement: RefreshSettlement,
  store: RefreshStore,
): RefreshOutcome {
  const current = store.read();
  if (settlement.status === 'rotated') {
    if (!current || current.refreshToken !== presentedRefreshToken) {
      return current ? { status: 'ready', accessToken: current.accessToken } : { status: 'absent' };
    }
    store.write(settlement.session);
    return { status: 'ready', accessToken: settlement.session.accessToken };
  }
  if (settlement.status === 'rejected') {
    if (!current || current.refreshToken !== presentedRefreshToken) {
      return current ? { status: 'ready', accessToken: current.accessToken } : { status: 'absent' };
    }
    store.clear();
    return { status: 'rejected' };
  }
  return { status: 'unavailable' };
}
