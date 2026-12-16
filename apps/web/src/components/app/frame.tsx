'use client';

import type { AccountProfile, ParentNotification } from '@wasli/shared';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { logoutSession, readSession, staffGet } from '@/lib/api';
import { staffFeedback } from './feedback';
import { dashCopy, type DashLocale, type DashText } from './copy';
import { formatDay } from './labels';
import { Icon, type IconName } from './icons';
import { DashProvider, useDash } from './locale';
import { Skeleton } from './skeleton';
import { ToastProvider, ToastViewport } from './toast';
import { ConfirmationDialog, EmptyState } from './ui';
import './dashboard.css';

function navLink(
  link: { href: string; icon: IconName },
  pathname: string,
  pages: DashText['pages'],
  onNavigate: () => void,
) {
  const name = link.href in pages ? pages[link.href as keyof DashText['pages']] : link.href;
  const active = pathname === link.href || (link.href !== '/app' && pathname.startsWith(`${link.href}/`));
  return (
    <Link key={link.href} href={link.href} className={active ? 'active' : undefined} title={name} onClick={onNavigate}>
      <Icon name={link.icon} />
      <span>{name}</span>
    </Link>
  );
}

const links: { href: string; roles: AccountProfile['roles'][number][]; icon: IconName }[] = [
  { href: '/app', roles: ['CENTER_ADMIN', 'TEACHER', 'RECEPTION'], icon: 'overview' },
  { href: '/app/pickups', roles: ['CENTER_ADMIN', 'TEACHER', 'RECEPTION'], icon: 'pickups' },
  { href: '/app/students', roles: ['CENTER_ADMIN', 'TEACHER', 'RECEPTION'], icon: 'students' },
  { href: '/app/parents', roles: ['CENTER_ADMIN'], icon: 'parents' },
  { href: '/app/teachers', roles: ['CENTER_ADMIN'], icon: 'teachers' },
  { href: '/app/classes', roles: ['CENTER_ADMIN', 'TEACHER', 'RECEPTION'], icon: 'classes' },
  { href: '/app/rooms', roles: ['CENTER_ADMIN'], icon: 'rooms' },
  { href: '/app/schedules', roles: ['CENTER_ADMIN', 'TEACHER', 'RECEPTION'], icon: 'schedules' },
  { href: '/app/history', roles: ['CENTER_ADMIN', 'TEACHER', 'RECEPTION'], icon: 'history' },
  { href: '/app/reports', roles: ['CENTER_ADMIN'], icon: 'reports' },
  { href: '/app/settings', roles: ['CENTER_ADMIN', 'TEACHER', 'RECEPTION', 'PARENT'], icon: 'settings' },
];

export function AppFrame({ children, preference }: { children: ReactNode; preference: DashLocale | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AccountProfile | null>(null);

  useEffect(() => {
    const session = readSession();
    if (!session) {
      setUser(null);
      router.replace('/login');
      return;
    }
    const staffRole = session.user.roles.some((role) => role === 'CENTER_ADMIN' || role === 'TEACHER' || role === 'RECEPTION');
    const platformOnly = session.user.roles.includes('PLATFORM_ADMIN') && !staffRole && !session.user.roles.includes('PARENT');
    if (platformOnly) {
      router.replace('/platform/centers');
      return;
    }
    if (!staffRole && session.user.roles.includes('PARENT')) {
      router.replace('/parent');
      return;
    }
    if (!staffRole && !session.user.roles.includes('PLATFORM_ADMIN')) {
      router.replace('/login');
      return;
    }
    setUser(session.user);
  }, [pathname, router]);

  const initial: DashLocale = preference ?? (user?.locale === 'ar' ? 'ar' : 'fr');
  return (
    <DashProvider initial={initial} preference={preference}>
      <FrameBody user={user}>{children}</FrameBody>
    </DashProvider>
  );
}

function FrameBody({ user, children }: { user: AccountProfile | null; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { locale, text, setLocale } = useDash();
  const [navOpen, setNavOpen] = useState(false);
  const [phoneNav, setPhoneNav] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [today, setToday] = useState('');
  const [centerName, setCenterName] = useState('');
  const visible = user ? links.filter((link) => link.roles.some((role) => user.roles.includes(role))) : [];
  const admin = user?.roles.includes('CENTER_ADMIN') ?? false;
  const ordered = admin ? visible : [...visible].sort((left, right) => Number(right.href === '/app/pickups') - Number(left.href === '/app/pickups'));
  const staff = user?.roles.some((role) => role === 'CENTER_ADMIN' || role === 'TEACHER' || role === 'RECEPTION') ?? false;
  const roleLine = user ? user.roles.map((role) => text.roles[role] ?? role).join(text.dir === 'rtl' ? '، ' : ' · ') : '';
  useEffect(() => {
    setToday(formatDay(new Date(), locale));
  }, [locale]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const sync = () => setPhoneNav(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (!staff) return;
    const session = readSession();
    if (!session) return;
    const controller = new AbortController();
    fetch(`${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}/api/v1/operations/overview`, {
      headers: { accept: 'application/json', authorization: `Bearer ${session.accessToken}` },
      signal: controller.signal,
    })
      .then(async (response) => (response.ok ? response.json() as Promise<{ center?: { name?: string } | null }> : null))
      .then((data) => {
        if (data?.center?.name) setCenterName(data.center.name);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [staff]);
  const initials = user ? `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase() : '';

  function logout(): void {
    void logoutSession().finally(() => router.replace('/login'));
  }

  return (
    <ToastProvider>
    <div className={text.dir === 'rtl' ? 'dk rtl' : 'dk'} lang={locale} dir={text.dir} data-nav={navOpen ? 'open' : 'closed'} aria-busy={user ? undefined : true} aria-label={user ? undefined : text.loading}>
      {user ? <button className="dk-scrim" type="button" aria-label={text.closeNav} onClick={() => setNavOpen(false)} /> : null}
      {user ? <aside className="dk-side" inert={phoneNav && !navOpen ? true : undefined} aria-hidden={phoneNav && !navOpen ? true : undefined}>
        <Link href="/app" className="dk-logo" onClick={() => setNavOpen(false)}>
          <span className="dk-mark">W</span>
          <span>Wasli</span>
        </Link>
        <nav className="dk-nav" aria-label={text.navLabel}>
          {ordered.map((link) => navLink(link, pathname, text.pages, () => setNavOpen(false)))}
        </nav>
        <div className="dk-identity">
          <span className="dk-avatar" aria-hidden="true">{initials}</span>
          <div className="dk-who">
            <strong>{user.firstName} {user.lastName}</strong>
            <span>{roleLine}</span>
          </div>
          <button className="dk-btn ghost" type="button" title={text.logout} onClick={() => setConfirmLogout(true)}>
            <Icon name="logout" size={16} />
            <span>{text.logout}</span>
          </button>
        </div>
      </aside> : (
        <aside className="dk-side" aria-hidden="true">
          <div className="dk-logo"><span className="dk-mark">W</span><span>Wasli</span></div>
          <nav className="dk-nav">
            {Array.from({ length: 8 }, (_, index) => <Skeleton key={index} className="dk-skel-nav" />)}
          </nav>
        </aside>
      )}
      <div className="dk-workspace">
        {user ? <header className="dk-top">
          <div className="dk-top-title">
            <button className="dk-icon-btn dk-menu" type="button" aria-label={text.openNav} onClick={() => setNavOpen(true)}>
              <Icon name="menu" />
            </button>
            <div className="dk-top-context">
              <p className="dk-top-center" title={centerName || undefined}>{centerName || text.navLabel}</p>
              {today ? <small><time dir={text.dir}>{today}</time></small> : null}
            </div>
          </div>
          <div className="dk-top-actions">
            <button className="dk-btn ghost dk-lang" type="button" onClick={() => setLocale(locale === 'fr' ? 'ar' : 'fr')}>{text.lang}</button>
            <Notifications label={text.notifications} empty={text.notificationsEmpty} />
            <div className="dk-userchip">
              <span className="dk-avatar" aria-hidden="true">{initials}</span>
              <span className="dk-who">
                <strong>{user.firstName} {user.lastName}</strong>
                <small>{roleLine}</small>
              </span>
            </div>
          </div>
        </header> : <header className="dk-top" aria-hidden="true"><Skeleton className="dk-skel-heading" /></header>}
        <section className="dk-content">
          {!user ? <p className="dk-loading" aria-busy="true">{text.loading}</p> : !staff ? (
            <article className="dk-card">
              <h2>{text.parentOnlyTitle}</h2>
              <p className="dk-note">{text.parentOnly}</p>
            </article>
          ) : children}
        </section>
      </div>
      {user ? <ConfirmationDialog
        open={confirmLogout}
        title={text.logoutTitle}
        body={text.logoutBody}
        confirmLabel={text.logout}
        cancelLabel={text.cancel}
        onConfirm={logout}
        onClose={() => setConfirmLogout(false)}
      /> : null}
      <ToastViewport />
    </div>
    </ToastProvider>
  );
}

function Notifications({ label, empty }: { label: string; empty: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ParentNotification[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { locale } = useDash();

  function toggle(): void {
    const next = !open;
    setOpen(next);
    if (!next || items) return;
    staffGet<{ notifications: ParentNotification[] }>('/notifications')
      .then((data) => setItems(data.notifications))
      .catch((caught: unknown) => setError(staffFeedback(caught, dashCopy[locale], dashCopy[locale].actionFailed)));
  }

  return (
    <div className="dk-popover">
      <button className="dk-icon-btn" type="button" aria-expanded={open} aria-label={label} onClick={toggle}>
        <Icon name="bell" />
      </button>
      {open ? (
        <div className="dk-panel">
          <strong>{label}</strong>
          {error ? <p>{error}</p> : null}
          {!items && !error ? (
            <div aria-hidden="true">
              <Skeleton className="dk-skel-line" />
              <Skeleton className="dk-skel-line short" style={{ marginTop: 8 }} />
            </div>
          ) : null}
          {items && items.length === 0 ? <EmptyState>{empty}</EmptyState> : null}
          {items?.map((item) => (
            <article key={item.id}>
              <strong>{item.title}</strong>
              <p>{item.body}</p>
              <p>{new Date(item.createdAt).toLocaleString(locale === 'ar' ? 'ar-MA' : 'fr-MA')}</p>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
