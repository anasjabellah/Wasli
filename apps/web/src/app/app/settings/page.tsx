'use client';

import type { AccountProfile } from '@wasli/shared';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useDash } from '@/components/app/locale';
import { FormSkeleton } from '@/components/app/skeleton';
import { ErrorState, PageHeader } from '@/components/app/ui';
import { GoogleSignInButton } from '@/components/auth/google-button';
import { staffFeedback } from '@/components/app/feedback';
import { useToast } from '@/components/app/toast';
import { linkGoogle, logoutSession, readSession, staffGet } from '@/lib/api';

type CenterProfile = {
  name: string;
  city: string | null;
  addressLine: string | null;
  phone: string | null;
  email: string | null;
};

export default function SettingsPage() {
  const router = useRouter();
  const { locale, text, setLocale } = useDash();
  const toast = useToast();
  const [user, setUser] = useState<AccountProfile | null>(null);
  const [center, setCenter] = useState<CenterProfile | null | undefined>(undefined);
  const [centerError, setCenterError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [googleError, setGoogleError] = useState<string | null>(null);

  useEffect(() => {
    setUser(readSession()?.user ?? null);
    let active = true;
    setCenterError(null);
    staffGet<{ center: CenterProfile | null }>('/operations/overview')
      .then((data) => {
        if (active) setCenter(data.center);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setCenterError(staffFeedback(caught, text, text.actionFailed));
      });
    return () => {
      active = false;
    };
  }, [attempt, text]);

  return (
    <>
      <PageHeader title={text.pages['/app/settings']} lede={text.settingsLede} />
      <div className="dk-sections">
        <article className="dk-card">
          <h2>{text.settingsAccount}</h2>
          {user ? (
            <dl className="dk-facts">
              <div><dt>{text.name}</dt><dd>{`${user.firstName} ${user.lastName}`}</dd></div>
              <div><dt>{text.email}</dt><dd dir="ltr">{user.email}</dd></div>
              <div><dt>{text.phone}</dt><dd dir="ltr">{user.phone || text.unavailable}</dd></div>
              <div><dt>{text.rolesLabel}</dt><dd>{user.roles.map((role) => text.roles[role] ?? role).join(locale === 'ar' ? '، ' : ' · ')}</dd></div>
            </dl>
          ) : <FormSkeleton fields={4} />}
          <p className="dk-muted">{text.settingsReadOnly}</p>
        </article>
        <article className="dk-card">
          <h2>{text.settingsCenter}</h2>
          {centerError ? <ErrorState message={centerError} retry={text.retry} onRetry={() => { setCenter(undefined); setCenterError(null); setAttempt((value) => value + 1); }} /> : center === undefined ? <FormSkeleton fields={3} /> : center ? (
            <>
              <dl className="dk-facts">
                <div><dt>{text.name}</dt><dd>{center.name}</dd></div>
                <div><dt>{text.city}</dt><dd>{center.city || text.unavailable}</dd></div>
                <div><dt>{text.address}</dt><dd>{center.addressLine || text.unavailable}</dd></div>
              </dl>
              <p className="dk-muted">{text.settingsReadOnly}</p>
            </>
          ) : <p className="dk-muted">{text.noCenter}</p>}
        </article>
        <article className="dk-card">
          <h2>{text.settingsContact}</h2>
          {centerError ? null : center === undefined ? <FormSkeleton fields={2} /> : center ? (
            <dl className="dk-facts">
              <div><dt>{text.phone}</dt><dd dir="ltr">{center.phone || text.unavailable}</dd></div>
              <div><dt>{text.email}</dt><dd dir="ltr">{center.email || text.unavailable}</dd></div>
            </dl>
          ) : <p className="dk-muted">{text.noCenter}</p>}
          <p className="dk-muted">{text.settingsReadOnly}</p>
        </article>
        <article className="dk-card">
          <h2>{text.settingsLanguage}</h2>
          <p className="dk-muted">{text.settingsLanguageNote}</p>
          <div className="dk-actions">
            <button className={locale === 'fr' ? 'dk-btn' : 'dk-btn ghost'} type="button" aria-pressed={locale === 'fr'} onClick={() => setLocale('fr')}>Français</button>
            <button className={locale === 'ar' ? 'dk-btn' : 'dk-btn ghost'} type="button" aria-pressed={locale === 'ar'} onClick={() => setLocale('ar')}>العربية</button>
          </div>
        </article>
        <article className="dk-card">
          <h2>{text.settingsSecurity}</h2>
          <p className="dk-muted">{text.settingsSecurityNote}</p>
          {googleError ? <p className="dk-error" role="alert">{googleError}</p> : null}
          <GoogleSignInButton
            label={text.googleLink}
            unavailable={text.googleUnavailable}
            onError={() => { setGoogleError(text.googleFailed); toast.error(text.toastFailed, text.googleFailed); }}
            onCredential={(credential, nonce) => {
              setGoogleError(null);
              void linkGoogle(credential, nonce)
                .then(() => toast.success(text.googleLinked))
                .catch((caught: unknown) => {
                  const message = staffFeedback(caught, text);
                  setGoogleError(message);
                  toast.error(text.toastFailed, message === text.toastFailed ? text.googleFailed : message);
                });
            }}
          />
          <button className="dk-btn" type="button" onClick={() => { void logoutSession().finally(() => router.replace('/login')); }}>{text.logout}</button>
        </article>
      </div>
    </>
  );
}
