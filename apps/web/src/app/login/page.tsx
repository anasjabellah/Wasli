'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { AuthGate } from '@/components/auth/auth-gate';
import { GoogleSignInButton } from '@/components/auth/google-button';
import { TurnstileField } from '@/components/auth/turnstile-field';
import { TextField } from '@/components/auth/text-field';
import { googleSignIn, login, pathForRoles, writeSession, type ApiError } from '@/lib/api';
import { authFailureKind, loginFieldIssues, type AuthFailure, type FieldIssue } from '@/lib/auth-form';
import '../auth.css';

const copy = {
  fr: {
    title: 'Bon retour.',
    lede: 'Connectez-vous pour accéder à votre espace Wasli.',
    identifier: 'E-mail ou téléphone',
    password: 'Mot de passe',
    policy: '8 à 128 caractères.',
    show: 'Afficher',
    hide: 'Masquer',
    submit: 'Se connecter',
    sending: 'Connexion…',
    create: 'Créer un centre',
    parent: 'Invitation d’un centre',
    forgot: 'Mot de passe oublié',
    google: 'Continuer avec Google',
    googleUnavailable: 'Google n’est pas configuré',
    required: 'Ce champ est obligatoire.',
    email: 'Adresse e-mail invalide.',
    phone: 'Indiquez un numéro de téléphone.',
    short: '3 caractères minimum.',
    long: 'Texte trop long.',
    passwordIssue: 'Le mot de passe compte de 8 à 128 caractères.',
    credentials: 'Identifiant ou mot de passe incorrect.',
    limited: 'Trop de tentatives. Réessayez dans quelques minutes.',
    unavailable: 'La connexion est momentanément indisponible. Réessayez.',
    captcha: 'La vérification de sécurité a échoué.',
    captchaUnavailable: 'La vérification de sécurité n’est pas configurée.',
    disabled: 'Ce compte est désactivé.',
    pending: 'Votre centre est en attente d’approbation.',
    rejected: 'L’inscription du centre a été refusée.',
    suspended: 'Ce centre est suspendu.',
    googleMissing: 'Aucun compte Wasli n’est associé à ce compte Google.',
    googleConflict: 'Ce compte est déjà associé à une autre identité Google.',
    googleUnverified: 'L’adresse Google doit être vérifiée.',
    googleFailed: 'La connexion Google a échoué.',
    timeout: 'Le serveur met trop de temps à répondre.',
    failed: 'Connexion impossible.',
    expired: 'Votre session a expiré. Connectez-vous à nouveau.',
  },
  ar: {
    title: 'مرحبًا بعودتك.',
    lede: 'سجّل الدخول للوصول إلى فضاء Wasli.',
    identifier: 'البريد أو الهاتف',
    password: 'كلمة السر',
    policy: 'من 8 إلى 128 حرفًا.',
    show: 'إظهار',
    hide: 'إخفاء',
    submit: 'دخول',
    sending: 'جارٍ الدخول…',
    create: 'فتح مركز',
    parent: 'دعوة من مركز',
    forgot: 'نسيت كلمة السر',
    google: 'المتابعة عبر Google',
    googleUnavailable: 'Google غير مهيأ',
    required: 'هذا الحقل إلزامي.',
    email: 'البريد غير صالح.',
    phone: 'أدخل رقم هاتف.',
    short: '3 أحرف على الأقل.',
    long: 'النص طويل جدًا.',
    passwordIssue: 'كلمة السر من 8 إلى 128 حرفًا.',
    credentials: 'المعرّف أو كلمة السر غير صحيحة.',
    limited: 'محاولات كثيرة. أعد المحاولة بعد قليل.',
    unavailable: 'تسجيل الدخول غير متاح مؤقتاً. أعد المحاولة.',
    captcha: 'فشل التحقق الأمني.',
    captchaUnavailable: 'التحقق الأمني غير مهيأ.',
    disabled: 'هذا الحساب موقوف.',
    pending: 'مركزك بانتظار الموافقة.',
    rejected: 'رُفض تسجيل المركز.',
    suspended: 'هذا المركز موقوف.',
    googleMissing: 'لا يوجد حساب Wasli مرتبط بحساب Google هذا.',
    googleConflict: 'هذا الحساب مرتبط بهوية Google أخرى.',
    googleUnverified: 'يجب تأكيد بريد Google.',
    googleFailed: 'تعذر الدخول عبر Google.',
    timeout: 'الخادم يتأخر في الرد.',
    failed: 'تعذر الدخول.',
    expired: 'انتهت الجلسة. سجّل الدخول من جديد.',
  },
};

function issueText(issue: FieldIssue | undefined, text: (typeof copy)[keyof typeof copy]): string | undefined {
  if (issue === 'required') return text.required;
  if (issue === 'email') return text.email;
  if (issue === 'phone') return text.phone;
  if (issue === 'short') return text.short;
  if (issue === 'long') return text.long;
  if (issue === 'password') return text.passwordIssue;
  return undefined;
}

function failureText(kind: AuthFailure, text: (typeof copy)[keyof typeof copy], reason?: string | null): string {
  const base = kind === 'credentials' ? text.credentials
    : kind === 'disabled' ? text.disabled
      : kind === 'pending' ? text.pending
        : kind === 'rejected' ? text.rejected
          : kind === 'suspended' ? text.suspended
            : kind === 'google-missing' ? text.googleMissing
              : kind === 'google-conflict' ? text.googleConflict
                : kind === 'google-unverified' ? text.googleUnverified
                  : kind === 'google' ? text.googleFailed
                    : kind === 'timeout' ? text.timeout
              : kind === 'limited' ? text.limited
                : kind === 'unavailable' ? text.unavailable
                : kind === 'captcha' ? text.captcha
                      : text.failed;
  return kind === 'rejected' && reason ? `${base} ${reason}` : base;
}

export default function LoginPage() {
  const router = useRouter();
  const [locale, setLocale] = useState<keyof typeof copy>('fr');
  const text = copy[locale];
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [touched, setTouched] = useState<{ identifier?: boolean; password?: boolean }>({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const pendingRef = useRef(false);
  const issues = loginFieldIssues(identifier, password);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('expired') === '1') setError(text.expired);
  }, [text.expired]);
  const invalid = Boolean(issues.identifier || issues.password);

  async function submit(): Promise<void> {
    if (pendingRef.current) return;
    setSubmitted(true);
    if (invalid) return;
    if (!turnstileToken) {
      setError(text.captchaUnavailable);
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      const session = await login(identifier.trim(), password, turnstileToken);
      writeSession(session);
      router.push(pathForRoles(session.user.roles));
    } catch (caught) {
      const failure = caught as ApiError;
      const kind = authFailureKind(failure);
      setError(failureText(kind, text, failure.rejectionReason));
      if (kind === 'credentials' || kind === 'captcha') setPassword('');
      setTurnstileToken('');
      pendingRef.current = false;
      setPending(false);
    }
  }

  function signInWithGoogle(credential: string, nonce: string): void {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    void googleSignIn(credential, nonce)
      .then((session) => {
        writeSession(session);
        router.push(pathForRoles(session.user.roles));
      })
      .catch((caught: unknown) => {
        const failure = caught as ApiError;
        setError(failureText(authFailureKind(failure), text, failure.rejectionReason));
        pendingRef.current = false;
        setPending(false);
      });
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
        <TextField
          label={text.identifier}
          dir="ltr"
          autoComplete="username"
          value={identifier}
          message={issueText((submitted || touched.identifier) ? issues.identifier : undefined, text)}
          onBlur={() => setTouched((current) => ({ ...current, identifier: true }))}
          onChange={(value) => { setIdentifier(value); setError(null); }}
        />
        <TextField
          label={text.password}
          type="password"
          dir="ltr"
          autoComplete="current-password"
          value={password}
          hint={text.policy}
          message={issueText((submitted || touched.password) ? issues.password : undefined, text)}
          reveal={{ shown: show, show: text.show, hide: text.hide, onToggle: () => setShow((value) => !value) }}
          onBlur={() => setTouched((current) => ({ ...current, password: true }))}
          onChange={(value) => { setPassword(value); setError(null); }}
        />
        <div className="ax-links">
          <Link href="/forgot-password">{text.forgot}</Link>
          <Link href="/register/parent">{text.parent}</Link>
        </div>
        {(submitted && issues.identifier && issues.password) ? (
          <div className="ax-error" role="alert">
            <p>{text.credentials}</p>
          </div>
        ) : null}
        <TurnstileField action="login" unavailable={text.captchaUnavailable} failed={text.captcha} onToken={setTurnstileToken} />
        {error ? <p className="ax-error" role="alert">{error}</p> : null}
        <button className="ax-btn" type="submit" disabled={pending || invalid || !turnstileToken} aria-busy={pending}>{pending ? text.sending : text.submit}</button>
        <GoogleSignInButton
          label={text.google}
          unavailable={text.googleUnavailable}
          onError={() => setError(text.googleFailed)}
          onCredential={signInWithGoogle}
        />
        <Link className="ax-create" href="/register">{text.create}</Link>
      </form>
    </AuthGate>
  );
}
