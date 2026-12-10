'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { dashCopy, type DashLocale } from '@/components/app/copy';
import '@/components/app/dashboard.css';
import { logoutSession, pathForRoles, readSession } from '@/lib/api';

export default function ParentPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<DashLocale>('fr');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const session = readSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    const staff = session.user.roles.some((role) => role === 'CENTER_ADMIN' || role === 'TEACHER' || role === 'RECEPTION' || role === 'PLATFORM_ADMIN');
    if (staff) {
      router.replace(pathForRoles(session.user.roles));
      return;
    }
    if (!session.user.roles.includes('PARENT')) {
      router.replace('/login');
      return;
    }
    setLocale(session.user.locale === 'ar' ? 'ar' : 'fr');
    setReady(true);
  }, [router]);

  if (!ready) return null;
  const text = dashCopy[locale];
  return (
    <main className={text.dir === 'rtl' ? 'dk rtl' : 'dk'} lang={locale} dir={text.dir} style={{ minHeight: '100dvh', padding: 24 }}>
      <article className="dk-card" style={{ maxWidth: 560 }}>
        <h1>{text.parentOnlyTitle}</h1>
        <p className="dk-note">{text.parentOnly}</p>
        <button className="dk-btn" type="button" onClick={() => void logoutSession().finally(() => router.replace('/login'))}>{text.logout}</button>
      </article>
    </main>
  );
}
