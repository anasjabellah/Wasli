'use client';

import { ACTIVE_PICKUP_STATUSES, type AccountProfile, type StaffPickup } from '@wasli/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { activityLabel, formatClock, formatDay, formatStamp, statusLabel } from '@/components/app/labels';
import { useDash } from '@/components/app/locale';
import { readableNameInitials } from '@/components/app/person-mark';
import { DashboardSkeleton } from '@/components/app/skeleton';
import { EmptyState, ErrorState, StatCard, StatusBadge } from '@/components/app/ui';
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

const QUEUE_RTL = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
const QUEUE_PREVIEW = 5;

function activityIcon(action: string): IconName {
  if (action.startsWith('student.')) return 'students';
  if (action.startsWith('parent.')) return 'parents';
  if (action.startsWith('teacher.')) return 'teachers';
  if (action.startsWith('class.')) return 'classes';
  if (action.startsWith('schedule.')) return 'schedules';
  if (action.startsWith('pickup.')) return 'pickups';
  if (action.startsWith('auth.')) return 'history';
  if (action.startsWith('center.')) return 'settings';
  return 'bolt';
}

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
    return <DashboardSkeleton label={text.loading} admin={user?.roles.includes('CENTER_ADMIN') ?? false} links={user?.roles.includes('CENTER_ADMIN') ? 6 : 3} />;
  }

  const active = ACTIVE_PICKUP_STATUSES.reduce((sum, status) => sum + (data.counts[status] ?? 0), 0);
  const latest = data.activity.slice(0, QUEUE_PREVIEW);
  const queue = data.active.slice(0, QUEUE_PREVIEW);
  const admin = user?.roles.includes('CENTER_ADMIN') ?? false;
  const shortcuts: { href: string; label: string; icon: IconName }[] = [
    { href: '/app/students', label: text.students, icon: 'students' },
    ...(admin ? [{ href: '/app/parents', label: text.links, icon: 'parents' as const }, { href: '/app/teachers', label: text.teachers, icon: 'teachers' as const }] : []),
    { href: '/app/classes', label: text.pages['/app/classes'], icon: 'classes' },
    ...(admin ? [{ href: '/app/rooms', label: text.pages['/app/rooms'], icon: 'rooms' as const }] : []),
    { href: '/app/schedules', label: text.pages['/app/schedules'], icon: 'schedules' },
  ];

  const greeting = `${text.overviewHello}${user ? `${text.helloComma}${user.firstName}` : ''}`;
  const queueLabel = (value: string) => (QUEUE_RTL.test(value) ? <bdi>{value}</bdi> : value);
  const now = new Date();
  const todayValue = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  return (
    <div className="dk-overview">
      <header className="dk-welcome">
        <div className="dk-welcome-copy">
          <h1>{greeting}</h1>
          <p className="dk-welcome-meta">
            {data.center?.name ? <span className="dk-welcome-center">{queueLabel(data.center.name)}</span> : null}
            <time dateTime={todayValue}>{formatDay(now, locale)}</time>
            <span>{text.overviewLede}</span>
          </p>
        </div>
        <Link href="/app/pickups" className="dk-live">
          <b>{active}</b>
          <span>{text.active}</span>
        </Link>
      </header>
      <div className="dk-kpi-row">
        {directory ? <StatCard label={text.students} value={directory.students} hint={text.kpiStudentsHint} href="/app/students" icon="students" tone="default" /> : null}
        {directory ? <StatCard label={text.links} value={directory.links} hint={text.kpiLinksHint} href="/app/parents" icon="parents" tone="secondary" /> : null}
        {directory ? <StatCard label={text.teachers} value={directory.teachers} hint={text.kpiTeachersHint} href="/app/teachers" icon="teachers" tone="info" /> : null}
        <StatCard label={text.active} value={active} hint={text.kpiActiveHint} href="/app/pickups" icon="pickups" tone="positive" />
      </div>
      <div className="dk-stage">
        <section className="dk-panel-card dk-queue">
          <header>
            <h2 className="dk-panel-title">
              <span className="dk-panel-mark" aria-hidden="true"><Icon name="students" size={16} /></span>
              {text.overviewQueue}
            </h2>
            <b>{active}</b>
          </header>
          {data.active.length === 0 ? <EmptyState icon="pickups">{text.noQueue}</EmptyState> : (
            <div className="dk-queue-sheet">
              <div className="dk-queue-cols">
                <span>{text.student}</span>
                <span>{text.parent}</span>
                <span>{text.time}</span>
                <span>{text.status}</span>
              </div>
              <ul className="dk-queue-list">
                {queue.map((request) => (
                  <li key={request.id}>
                    <div className="dk-queue-who">
                      <span className="dk-queue-avatar" aria-hidden="true">{readableNameInitials(request.studentName) || '–'}</span>
                      <span className="dk-queue-id">
                        <strong title={request.studentName}>{queueLabel(request.studentName)}</strong>
                        <span title={request.className ?? text.unavailable}>{queueLabel(request.className ?? text.unavailable)}</span>
                      </span>
                    </div>
                    <span className="dk-queue-parent" title={request.parentName || text.unavailable}>{queueLabel(request.parentName || text.unavailable)}</span>
                    <time className="dk-queue-time" dir="ltr" dateTime={request.requestedAt}>
                      <Icon name="clock" size={14} />
                      {formatClock(request.requestedAt, locale)}
                    </time>
                    <StatusBadge status={request.status} label={statusLabel(request.status, locale)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <footer className="dk-queue-foot">
            <Link href="/app/pickups">{`${text.overviewQueueAll} ${'\u2066'}(${active})${'\u2069'}`}</Link>
          </footer>
        </section>
        <div className="dk-aside">
        <section className="dk-panel-card dk-recent">
          <header>
            <h2 className="dk-panel-title">
              <span className="dk-panel-mark" aria-hidden="true"><Icon name="bolt" size={16} /></span>
              {text.overviewRecent}
            </h2>
            <Link href="/app/history">{text.seeAll}</Link>
          </header>
          {latest.length === 0 ? <EmptyState icon="history">{text.noRecent}</EmptyState> : (
            <ol className="dk-activity">
              {latest.map((entry) => (
                <li key={entry.id}>
                  <span className="dk-activity-icon" aria-hidden="true"><Icon name={activityIcon(entry.action)} size={15} /></span>
                  <div className="dk-activity-copy">
                    <strong>{activityLabel(entry.action, locale)}</strong>
                    <p className="dk-activity-meta">
                      {entry.actorName ? <small>{queueLabel(entry.actorName)}</small> : null}
                      <time dir="ltr" dateTime={entry.createdAt}>{formatStamp(entry.createdAt, locale)}</time>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
        <div className="dk-aside-metrics">
          <Link href="/app/pickups" className="dk-status-card is-preparing">
            <span className="dk-status-mark" aria-hidden="true"><Icon name="clock" size={16} /></span>
            <span>{text.preparing}</span>
            <strong>{data.counts.PREPARING ?? 0}</strong>
            <small>{text.kpiPreparingHint}</small>
          </Link>
          <Link href="/app/pickups" className="dk-status-card is-ready">
            <span className="dk-status-mark" aria-hidden="true"><Icon name="check" size={16} /></span>
            <span>{text.ready}</span>
            <strong>{data.counts.READY ?? 0}</strong>
            <small>{text.kpiReadyHint}</small>
          </Link>
        </div>
        </div>
      </div>
      <nav className="dk-jump" aria-label={text.overviewLinks}>
          <h2>{text.overviewLinks}</h2>
          <div className="dk-jump-list">
            {shortcuts.map((item) => (
              <Link key={item.href} href={item.href}>
                <span className="dk-link-icon" aria-hidden="true"><Icon name={item.icon} size={16} /></span>
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
      </nav>
    </div>
  );
}
