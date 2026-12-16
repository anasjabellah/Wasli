'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { AuthGate } from '@/components/auth/auth-gate';
import { verifyCenterRegistration, type ApiError } from '@/lib/api';
import { authFailureKind } from '@/lib/auth-form';
import '../../auth.css';

const copy = {
  fr: {
    title: 'Confirmation du centre',
    lede: 'Ce lien confirme l’adresse de l’administrateur. Le centre entre ensuite en approbation. Aucune session n’est ouverte.',
    submit: 'Confirmer l’adresse',
    sending: 'Confirmation…',
    done: 'Adresse confirmée. Le centre est en attente d’approbation.',
    missing: 'Le lien de confirmation est incomplet.',
    invalid: 'Ce lien est invalide ou expiré.',
    failed: 'La confirmation a échoué.',
    timeout: 'Le serveur met trop de temps à répondre.',
    login: 'Se connecter',
  },
  ar: {
    title: 'تأكيد المركز',
    lede: 'يؤكد هذا الرابط بريد المسؤول. يدخل المركز بعدها مسار الموافقة. لا تُفتح أي جلسة.',
    submit: 'تأكيد البريد',
    sending: 'جارٍ التأكيد…',
    done: 'تم تأكيد البريد. المركز في انتظار الموافقة.',
    missing: 'رابط التأكيد ناقص.',
    invalid: 'هذا الرابط غير صالح أو منتهٍ.',
    failed: 'تعذر التأكيد.',
    timeout: 'الخادم يتأخر في الرد.',
    login: 'تسجيل الدخول',
  },
};

function VerifyForm() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [locale, setLocale] = useState<keyof typeof copy>('fr');
  const text = copy[locale];
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const missing = token.trim().length < 20;

  async function submit(): Promise<void> {
    if (pendingRef.current || done || missing) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      await verifyCenterRegistration(token.trim());
      setDone(true);
    } catch (caught) {
      const kind = authFailureKind(caught as ApiError);
      setError(kind === 'timeout' ? text.timeout : text.invalid);
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  return (
    <AuthGate locale={locale} onLocale={() => { setLocale(locale === 'fr' ? 'ar' : 'fr'); setError(null); }}>
      <form className="ax-gate-form" noValidate aria-busy={pending} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <h2>{text.title}</h2>
        <p className="ax-lede">{text.lede}</p>
        {done ? <p className="ax-success" role="status">{text.done}</p> : null}
        {missing ? <p className="ax-error" role="alert">{text.missing}</p> : null}
        {error ? <p className="ax-error" role="alert">{error}</p> : null}
        <button className="ax-btn" type="submit" disabled={pending || done || missing} aria-busy={pending}>{pending ? text.sending : text.submit}</button>
        <Link className="ax-create" href="/login">{text.login}</Link>
      </form>
    </AuthGate>
  );
}

export default function VerifyCenterPage() {
  return (
    <Suspense fallback={null}>
      <VerifyForm />
    </Suspense>
  );
}
