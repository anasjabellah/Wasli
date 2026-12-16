'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { AuthGate } from '@/components/auth/auth-gate';
import { TextField } from '@/components/auth/text-field';
import { forgotPassword, type ApiError } from '@/lib/api';
import { authFailureKind, forgotFieldIssue } from '@/lib/auth-form';
import '../auth.css';

const copy = {
  fr: {
    title: 'Mot de passe oublié',
    lede: 'Indiquez votre e-mail. La réponse est la même qu’un compte existe ou non.',
    email: 'E-mail',
    submit: 'Envoyer',
    sending: 'Envoi…',
    done: 'Si un compte correspond à cet e-mail, les instructions ont été préparées. L’envoi du message dépend de la configuration du serveur.',
    required: 'Ce champ est obligatoire.',
    invalid: 'Adresse e-mail invalide.',
    long: 'Texte trop long.',
    failed: 'La demande n’a pas abouti.',
    timeout: 'Le serveur met trop de temps à répondre.',
    back: 'Retour à la connexion',
  },
  ar: {
    title: 'نسيت كلمة السر',
    lede: 'أدخل بريدك. الرد واحد سواء وُجد حساب أم لا.',
    email: 'البريد',
    submit: 'إرسال',
    sending: 'جارٍ الإرسال…',
    done: 'إذا وُجد حساب لهذا البريد، جُهّزت التعليمات. إرسال الرسالة يعتمد على إعداد الخادم.',
    required: 'هذا الحقل إلزامي.',
    invalid: 'البريد غير صالح.',
    long: 'النص طويل جدًا.',
    failed: 'تعذر إرسال الطلب.',
    timeout: 'الخادم يتأخر في الرد.',
    back: 'العودة إلى الدخول',
  },
};

export default function ForgotPasswordPage() {
  const [locale, setLocale] = useState<keyof typeof copy>('fr');
  const text = copy[locale];
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const issue = forgotFieldIssue(email);
  const message = (submitted || touched) && issue === 'required' ? text.required : (submitted || touched) && issue === 'long' ? text.long : (submitted || touched) && issue ? text.invalid : undefined;

  async function submit(): Promise<void> {
    if (pendingRef.current || done) return;
    setSubmitted(true);
    if (issue) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      await forgotPassword(email.trim());
      setDone(true);
    } catch (caught) {
      setError(authFailureKind(caught as ApiError) === 'timeout' ? text.timeout : text.failed);
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  return (
    <AuthGate locale={locale} onLocale={() => { setLocale(locale === 'fr' ? 'ar' : 'fr'); setError(null); }}>
      <form
        className="ax-gate-form"
        noValidate
        aria-busy={pending}
        onSubmit={(event) => { event.preventDefault(); void submit(); }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.target instanceof HTMLButtonElement) return;
          event.preventDefault();
          void submit();
        }}
      >
        <h2>{text.title}</h2>
        <p className="ax-lede">{text.lede}</p>
        <TextField label={text.email} type="email" dir="ltr" autoComplete="email" value={email} message={message} onBlur={() => setTouched(true)} onChange={(value) => { setEmail(value); setError(null); }} />
        {done ? <p className="ax-success" role="status">{text.done}</p> : null}
        {error ? <p className="ax-error" role="alert">{error}</p> : null}
        <button className="ax-btn" type="submit" disabled={pending || done || Boolean(issue)} aria-busy={pending}>{pending ? text.sending : text.submit}</button>
        <Link className="ax-create" href="/login">{text.back}</Link>
      </form>
    </AuthGate>
  );
}
