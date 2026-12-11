'use client';

import { ACTIVE_PICKUP_STATUSES, type AccountProfile, type StaffPickup } from '@wasli/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { activityLabel, formatClock, formatStamp, statusLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { DashboardSkeleton } from '@/components/app/skeleton';
import { EmptyState, ErrorState, PageHeader, StatCard, StatusBadge } from '@/components/app/ui';
import { staffFeedback } from '@/components/app/feedback';
import { readSession, staffGet } from '@/lib/api';
import { Icon, type IconName } from '@/components/app/icons';

type CenterProfile = {
  id: string;
  name: string;
  city: string | null;
  addressLine: string | null;
  phone: string | null;
  email: string | null;
};

type Activity = {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
  actorName: string | null;
};

type Overview = {
  counts: Record<string, number>;
  active: StaffPickup[];
  recent: StaffPickup[];
  center: CenterProfile | null;
  activity: Activity[];
};

export default function OverviewPage() {
  const { locale, text } = useDash();
  const [data, setData] = useState<Overview | null>(null);
  const [directory, setDirectory] = useState<{ students: number; links: number; teachers: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [user, setUser] = useState<AccountProfile | null>(null);

  function load(): void {
    const current = readSession()?.user ?? null;
    setUser(current);
    const admin = current?.roles.includes('CENTER_ADMIN') ?? false;
    setError(null);
    staffGet<Overview>('/operations/overview')
      .then(async (overview) => {
        if (admin) {
          const summary = await staffGet<{ students: number; links: number; teachers: number }>('/directory/summary');
          setDirectory(summary);
        }
        setData(overview);
      })
      .catch((caught: unknown) => setError(staffFeedback(caught, text, text.actionFailed)));
  }

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 8000);
    return () => window.clearInterval(timer);
  }, []);

  if (error && !data) return <ErrorState message={error} retry={text.retry} onRetry={load} />;
  if (!data) {
    return <DashboardSkeleton label={text.loading} cards={user?.roles.includes('CENTER_ADMIN') ? 6 : 3} links={user?.roles.includes('CENTER_ADMIN') ? 6 : 3} />;
  }

  const active = ACTIVE_PICKUP_STATUSES.reduce((sum, status) => sum + (data.counts[status] ?? 0), 0);
  const latest = data.activity.slice(0, 5);
  const admin = user?.roles.includes('CENTER_ADMIN') ?? false;
  const shortcuts: { href: string; label: string; icon: IconName }[] = [
    { href: '/app/students', label: text.students, icon: 'students' },
    ...(admin ? [{ href: '/app/parents', label: text.links, icon: 'parents' as const }, { href: '/app/teachers', label: text.teachers, icon: 'teachers' as const }] : []),
    { href: '/app/classes', label: text.pages['/app/classes'], icon: 'classes' },
    ...(admin ? [{ href: '/app/rooms', label: text.pages['/app/rooms'], icon: 'rooms' as const }] : []),
    { href: '/app/schedules', label: text.pages['/app/schedules'], icon: 'schedules' },
  ];

  return (
    <>
      <PageHeader title={`${text.overviewHello}${user ? `${text.helloComma}${user.firstName}` : ''}`} lede={text.overviewLede} meta={data.center?.name} />
      <div className="dk-stats">
        {directory ? <StatCard label={text.students} value={directory.students} href="/app/students" icon="students" /> : null}
        {directory ? <StatCard label={text.links} value={directory.links} href="/app/parents" icon="parents" accent="blue" /> : null}
        {directory ? <StatCard label={text.teachers} value={directory.teachers} href="/app/teachers" icon="teachers" /> : null}
        <StatCard label={text.active} value={active} href="/app/pickups" icon="pickups" accent="navy" />
        <StatCard label={text.preparing} value={data.counts.PREPARING ?? 0} href="/app/pickups" icon="schedules" />
        <StatCard label={text.ready} value={data.counts.READY ?? 0} href="/app/pickups" icon="check" accent="lime" />
      </div>
      <div className="dk-grid">
        <section className="dk-panel-card navy dk-queue">
          <header>
            <h2>{text.overviewQueue}</h2>
            <b>{active}</b>
          </header>
          {data.active.length === 0 ? <EmptyState icon="pickups">{text.noQueue}</EmptyState> : (
            <ul className="dk-queue-list">
              {data.active.map((request) => (
                <li key={request.id}>
                  <div>
                    <strong>{request.studentName}</strong>
                    <span>{request.className ?? text.unavailable}</span>
                  </div>
                  <span>{request.parentName || text.unavailable}</span>
                  <time dir="ltr" dateTime={request.requestedAt}>{formatClock(request.requestedAt, locale)}</time>
                  <StatusBadge status={request.status} label={statusLabel(request.status, locale)} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="dk-panel-card">
          <header>
            <h2>{text.overviewRecent}</h2>
            <Link href="/app/history">{text.seeAll}</Link>
          </header>
          {latest.length === 0 ? <EmptyState icon="history">{text.noRecent}</EmptyState> : (
            <ol className="dk-activity">
              {latest.map((entry) => (
                <li key={entry.id}>
                  <strong>{activityLabel(entry.action, locale)}</strong>
                  {entry.actorName ? <small>{entry.actorName}</small> : null}
                  <time dir="ltr" dateTime={entry.createdAt}>{formatStamp(entry.createdAt, locale)}</time>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
      <section>
        <h2>{text.overviewLinks}</h2>
        <div className="dk-links">
          {shortcuts.map((item) => (
            <Link key={item.href} href={item.href}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
