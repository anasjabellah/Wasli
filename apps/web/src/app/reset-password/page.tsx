'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { AuthGate } from '@/components/auth/auth-gate';
import { TextField } from '@/components/auth/text-field';
import { resetPassword, type ApiError } from '@/lib/api';
import { authFailureKind, resetFieldIssues, type FieldIssue } from '@/lib/auth-form';
import '../auth.css';

const copy = {
  fr: {
    title: 'Nouveau mot de passe',
    lede: 'Choisissez un mot de passe de 8 à 128 caractères. Les sessions existantes seront fermées.',
    password: 'Mot de passe',
    confirm: 'Confirmer le mot de passe',
    policy: '8 à 128 caractères.',
    show: 'Afficher',
    hide: 'Masquer',
    submit: 'Enregistrer',
    sending: 'Enregistrement…',
    done: 'Mot de passe mis à jour. Vous pouvez vous connecter.',
    required: 'Ce champ est obligatoire.',
    passwordIssue: 'Le mot de passe compte de 8 à 128 caractères.',
    long: 'Texte trop long.',
    mismatch: 'Les mots de passe ne correspondent pas.',
    missing: 'Le lien de réinitialisation est incomplet.',
    expired: 'Ce lien est invalide ou expiré. Demandez-en un nouveau.',
    failed: 'La réinitialisation a échoué.',
    timeout: 'Le serveur met trop de temps à répondre.',
    login: 'Se connecter',
  },
  ar: {
    title: 'كلمة سر جديدة',
    lede: 'اختر كلمة سر من 8 إلى 128 حرفًا. ستُغلق الجلسات الحالية.',
    password: 'كلمة السر',
    confirm: 'تأكيد كلمة السر',
    policy: 'من 8 إلى 128 حرفًا.',
    show: 'إظهار',
    hide: 'إخفاء',
    submit: 'حفظ',
    sending: 'جارٍ الحفظ…',
    done: 'تم تحديث كلمة السر. يمكنك الدخول.',
    required: 'هذا الحقل إلزامي.',
    passwordIssue: 'كلمة السر من 8 إلى 128 حرفًا.',
    long: 'النص طويل جدًا.',
    mismatch: 'كلمتا السر غير متطابقتين.',
    missing: 'رابط إعادة التعيين ناقص.',
    expired: 'هذا الرابط غير صالح أو منتهي. اطلب رابطًا جديدًا.',
    failed: 'تعذر إعادة التعيين.',
    timeout: 'الخادم يتأخر في الرد.',
    login: 'دخول',
  },
};

function issueText(issue: FieldIssue | undefined, text: (typeof copy)[keyof typeof copy]): string | undefined {
  if (issue === 'required') return text.required;
  if (issue === 'password') return text.passwordIssue;
  if (issue === 'long') return text.long;
  if (issue === 'mismatch') return text.mismatch;
  return undefined;
}

function ResetForm() {
  const params = useSearchParams();
  const token = params.get('token') ?? '';
  const [locale, setLocale] = useState<keyof typeof copy>('fr');
  const text = copy[locale];
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [touched, setTouched] = useState<{ password?: boolean; confirm?: boolean }>({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const issues = resetFieldIssues({ token, password, confirmPassword: confirm });
  const invalid = Boolean(issues.token || issues.password || issues.confirmPassword);

  async function submit(): Promise<void> {
    if (pendingRef.current || done) return;
    setSubmitted(true);
    if (issues.token) return;
    if (issues.password || issues.confirmPassword) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      await resetPassword({ token: token.trim(), password, confirmPassword: confirm });
      setDone(true);
    } catch (caught) {
      const kind = authFailureKind(caught as ApiError);
      setError(kind === 'reset' ? text.expired : kind === 'timeout' ? text.timeout : text.failed);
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
        <TextField label={text.password} type="password" dir="ltr" autoComplete="new-password" hint={text.policy} value={password} message={issueText((submitted || touched.password) ? issues.password : undefined, text)} reveal={{ shown: showPassword, show: text.show, hide: text.hide, onToggle: () => setShowPassword((value) => !value) }} onBlur={() => setTouched((current) => ({ ...current, password: true }))} onChange={(value) => { setPassword(value); setError(null); }} />
        <TextField label={text.confirm} type="password" dir="ltr" autoComplete="new-password" value={confirm} message={issueText((submitted || touched.confirm) ? issues.confirmPassword : undefined, text)} reveal={{ shown: showConfirm, show: text.show, hide: text.hide, onToggle: () => setShowConfirm((value) => !value) }} onBlur={() => setTouched((current) => ({ ...current, confirm: true }))} onChange={(value) => { setConfirm(value); setError(null); }} />
        {done ? <p className="ax-success" role="status">{text.done}</p> : null}
        {issues.token ? <p className="ax-error" role="alert">{text.missing}</p> : null}
        {error ? <p className="ax-error" role="alert">{error}</p> : null}
        <button className="ax-btn" type="submit" disabled={pending || done || invalid} aria-busy={pending}>{pending ? text.sending : text.submit}</button>
        <Link className="ax-create" href="/login">{text.login}</Link>
      </form>
    </AuthGate>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}
