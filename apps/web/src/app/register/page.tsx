'use client';

import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { TurnstileField } from '@/components/auth/turnstile-field';
import { registerCenter, resendCenterRegistration, type ApiError } from '@/lib/api';
import { authFailureKind, centerFieldIssues, centerPayload, compact, type CenterFields, type FieldIssue } from '@/lib/auth-form';
import { passwordStrength } from '@wasli/validation';
import '../auth.css';

const copy = {
  fr: {
    dir: 'ltr' as const,
    lang: 'العربية',
    account: 'Déjà un compte ?',
    login: 'Se connecter',
    headline: 'Votre centre, mieux organisé.',
    support: 'Centralisez vos élèves, vos équipes et la sortie des enfants avec Wasli.',
    caption: 'Aperçu d’interface. Les prénoms sont des exemples.',
    file: 'File',
    ready: 'Prêt',
    preparing: 'Préparation',
    klass: 'Maths 4e',
    pickup: 'Sortie',
    pickupBody: 'Amina est prête',
    kicker: 'Inscription',
    title: 'Ouvrir un centre',
    lede: 'Créez votre espace Wasli en quelques étapes.',
    stepCenter: 'Informations du centre',
    stepAdmin: 'Administrateur',
    name: 'Nom du centre',
    centerEmail: 'E-mail du centre',
    phone: 'Téléphone',
    city: 'Ville',
    address: 'Adresse complète (optionnel)',
    first: 'Prénom',
    last: 'Nom',
    email: 'E-mail',
    adminPhone: 'Téléphone (optionnel)',
    password: 'Mot de passe',
    confirm: 'Confirmer le mot de passe',
    show: 'Afficher',
    hide: 'Masquer',
    continue: 'Continuer',
    back: 'Retour',
    submit: 'Créer mon centre',
    sending: 'Création…',
    note: 'Le centre n’entre en approbation qu’après confirmation de l’e-mail. Cette confirmation n’est pas envoyée tant que le courrier n’est pas configuré.',
    parent: 'Les parents rejoignent par invitation',
    pendingTitle: 'Vérifiez votre e-mail',
    pendingBody: 'Si cette demande peut être ouverte, un message de confirmation a été préparé. Le centre entre en approbation seulement après l’ouverture de ce lien.',
    resend: 'Renvoyer le message',
    resending: 'Envoi…',
    resent: 'Si un message peut être envoyé, il a été préparé.',
    requiredField: 'Ce champ est obligatoire.',
    emailInvalid: 'Adresse e-mail invalide.',
    phoneShort: 'Indiquez au moins 8 caractères.',
    tooLong: 'Texte trop long.',
    policy: '8 à 128 caractères, avec des lettres et un chiffre.',
    strengthWeak: 'Faible',
    strengthMedium: 'Correct',
    strengthStrong: 'Solide',
    terms: 'J’accepte les conditions d’utilisation et la politique de confidentialité.',
    termsLink: 'Conditions',
    privacyLink: 'Confidentialité',
    summary: 'Corrigez les points suivants.',
    captchaUnavailable: 'La vérification de sécurité n’est pas configurée.',
    captchaFailed: 'Vérification de sécurité',
    passwordShort: 'Choisissez un mot de passe avec des lettres et un chiffre, différent des mots de passe courants.',
    short: 'Texte trop court.',
    duplicate: 'Cette demande n’a pas pu être confirmée.',
    mismatch: 'Les mots de passe ne correspondent pas.',
    failed: 'Création impossible.',
    delivery: 'L’inscription ne peut pas être confirmée pour le moment.',
  },
  ar: {
    dir: 'rtl' as const,
    lang: 'Français',
    account: 'لديك حساب؟',
    login: 'دخول',
    headline: 'مركزك، بتنظيم أفضل.',
    support: 'اجمع تلاميذك وفرقك وخروج الأطفال في Wasli.',
    caption: 'معاينة للواجهة. الأسماء أمثلة.',
    file: 'الصف',
    ready: 'جاهز',
    preparing: 'تحضير',
    klass: 'رياضيات',
    pickup: 'خروج',
    pickupBody: 'أمينة جاهزة',
    kicker: 'تسجيل',
    title: 'فتح مركز',
    lede: 'أنشئ فضاء Wasli في خطوات قليلة.',
    stepCenter: 'معلومات المركز',
    stepAdmin: 'المدير',
    name: 'اسم المركز',
    centerEmail: 'بريد المركز',
    phone: 'الهاتف',
    city: 'المدينة',
    address: 'العنوان الكامل (اختياري)',
    first: 'الاسم',
    last: 'النسب',
    email: 'البريد',
    adminPhone: 'الهاتف (اختياري)',
    password: 'كلمة السر',
    confirm: 'تأكيد كلمة السر',
    show: 'إظهار',
    hide: 'إخفاء',
    continue: 'متابعة',
    back: 'رجوع',
    submit: 'أنشئ مركزي',
    sending: 'جارٍ الإنشاء…',
    note: 'لا يدخل المركز مسار الموافقة إلا بعد تأكيد البريد. لا يُرسل التأكيد قبل إعداد البريد.',
    parent: 'ينضم الأولياء بدعوة',
    pendingTitle: 'أكّد بريدك',
    pendingBody: 'إذا أمكن فتح هذا الطلب، جُهّزت رسالة تأكيد. يدخل المركز الموافقة فقط بعد فتح الرابط.',
    resend: 'إعادة إرسال الرسالة',
    resending: 'جارٍ الإرسال…',
    resent: 'إذا أمكن إرسال رسالة، فقد جُهّزت.',
    requiredField: 'هذا الحقل إلزامي.',
    emailInvalid: 'البريد غير صالح.',
    phoneShort: '8 أحرف على الأقل.',
    tooLong: 'النص طويل جدًا.',
    policy: 'من 8 إلى 128 حرفًا، مع حروف ورقم.',
    strengthWeak: 'ضعيفة',
    strengthMedium: 'مقبولة',
    strengthStrong: 'قوية',
    terms: 'أقبل شروط الاستخدام وسياسة الخصوصية.',
    termsLink: 'الشروط',
    privacyLink: 'الخصوصية',
    summary: 'صحّح النقاط التالية.',
    captchaUnavailable: 'التحقق الأمني غير مهيأ.',
    captchaFailed: 'التحقق الأمني',
    passwordShort: 'اختر كلمة سر فيها حروف ورقم، ومختلفة عن كلمات السر الشائعة.',
    short: 'النص قصير جدًا.',
    duplicate: 'تعذر تأكيد هذا الطلب.',
    mismatch: 'كلمتا السر غير متطابقتين.',
    failed: 'تعذر الإنشاء.',
    delivery: 'لا يمكن تأكيد التسجيل الآن.',
  },
};

type IssueMap = Partial<Record<keyof CenterFields, FieldIssue>>;

function issueText(reason: FieldIssue | undefined, text: (typeof copy)[keyof typeof copy]): string | undefined {
  if (reason === 'required') return text.requiredField;
  if (reason === 'email') return text.emailInvalid;
  if (reason === 'phone') return text.phoneShort;
  if (reason === 'short') return text.short;
  if (reason === 'long') return text.tooLong;
  if (reason === 'password') return text.passwordShort;
  if (reason === 'mismatch') return text.mismatch;
  return undefined;
}

type Fields = CenterFields;

const empty: Fields = {
  centerName: '',
  centerEmail: '',
  centerPhone: '',
  city: '',
  addressLine: '',
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  password: '',
  confirmPassword: '',
  acceptedTerms: false,
  turnstileToken: '',
};

function Field({
  label, value, onChange, onBlur, message, hint, type = 'text', autoComplete, span = false, dir, reveal,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: (value: string) => void;
  message?: string;
  hint?: string;
  type?: string;
  autoComplete?: string;
  span?: boolean;
  dir?: 'ltr';
  reveal?: { shown: boolean; show: string; hide: string; onToggle: () => void };
}) {
  const id = useId();
  const messageId = `${id}-message`;
  return (
    <label className={span ? 'ax-span' : undefined} htmlFor={id}>
      {reveal ? (
        <span className="ax-label-row">
          {label}
          <button className="ax-reveal" type="button" aria-pressed={reveal.shown} aria-label={reveal.shown ? reveal.hide : reveal.show} onClick={reveal.onToggle}>
            {reveal.shown ? reveal.hide : reveal.show}
          </button>
        </span>
      ) : label}
      <input
        id={id}
        className={message ? 'ax-field invalid' : 'ax-field'}
        type={reveal?.shown ? 'text' : type}
        dir={dir}
        value={value}
        autoComplete={autoComplete}
        aria-invalid={message ? true : undefined}
        aria-describedby={message || hint ? messageId : undefined}
        onBlur={onBlur ? (event) => onBlur(event.target.value) : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {message ? <small id={messageId} className="ax-hint">{message}</small> : hint ? <small id={messageId} className="ax-policy">{hint}</small> : null}
    </label>
  );
}

export default function RegisterPage() {
  const [locale, setLocale] = useState<keyof typeof copy>('fr');
  const text = copy[locale];
  const [fields, setFields] = useState<Fields>(empty);
  const [step, setStep] = useState<1 | 2>(1);
  const [issues, setIssues] = useState<IssueMap>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [registered, setRegistered] = useState(false);
  const pendingRef = useRef(false);

  function set(key: 'centerName' | 'centerEmail' | 'centerPhone' | 'city' | 'addressLine' | 'firstName' | 'lastName' | 'email' | 'phone' | 'password' | 'confirmPassword', value: string): void {
    const nextFields = { ...fields, [key]: value };
    const nextIssues = centerFieldIssues(nextFields);
    setFields(nextFields);
    setIssues((current) => {
      if (!current[key] && !(key === 'password' && current.confirmPassword)) return current;
      const next = { ...current };
      if (nextIssues[key]) next[key] = nextIssues[key];
      else delete next[key];
      if (key === 'password' && current.confirmPassword) {
        if (nextIssues.confirmPassword) next.confirmPassword = nextIssues.confirmPassword;
        else delete next.confirmPassword;
      }
      return next;
    });
    setError(null);
  }

  function problemsFor(keys: Array<keyof Fields>): IssueMap {
    const all = centerFieldIssues(fields);
    return compact(Object.fromEntries(keys.map((key) => [key, all[key]])) as IssueMap);
  }

  const centerKeys: Array<keyof Fields> = ['centerName', 'centerEmail', 'centerPhone', 'city', 'addressLine'];
  const adminKeys: Array<keyof Fields> = ['firstName', 'lastName', 'email', 'phone', 'password', 'confirmPassword', 'acceptedTerms'];

  function blur(key: keyof Fields, value: string): void {
    const reason = centerFieldIssues({ ...fields, [key]: value })[key];
    setIssues((current) => {
      const next = { ...current };
      if (reason) next[key] = reason;
      else delete next[key];
      return next;
    });
  }

  function next(): void {
    const problems = problemsFor(centerKeys);
    setIssues(problems);
    if (Object.keys(problems).length > 0) return;
    setError(null);
    setStep(2);
  }

  async function submit(): Promise<void> {
    if (pendingRef.current) return;
    const center = problemsFor(centerKeys);
    if (Object.keys(center).length > 0) {
      setIssues(center);
      setStep(1);
      return;
    }
    const admin = problemsFor(adminKeys);
    setIssues(admin);
    if (Object.keys(admin).length > 0) {
      setFields((current) => ({ ...current, password: '', confirmPassword: '', turnstileToken: '' }));
      return;
    }
    if (!fields.turnstileToken) {
      setError(text.captchaUnavailable);
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      await registerCenter(centerPayload(fields));
      setFields((current) => ({ ...current, password: '', confirmPassword: '', turnstileToken: '' }));
      setRegistered(true);
    } catch (caught) {
      const kind = authFailureKind(caught as ApiError);
      setError(kind === 'delivery' ? text.delivery : kind === 'captcha' ? text.captchaUnavailable : text.failed);
      setFields((current) => ({ ...current, password: '', confirmPassword: '', turnstileToken: '' }));
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  return (
    <main className={text.dir === 'rtl' ? 'ax ax-split rtl' : 'ax ax-split'} lang={locale} dir={text.dir}>
      <aside className="ax-brand">
        <div className="ax-brand-top">
          <Link href="/" className="ax-logo"><span className="ax-mark">W</span> Wasli</Link>
          <button className="ax-lang" type="button" onClick={() => { setLocale(locale === 'fr' ? 'ar' : 'fr'); setError(null); }}>{text.lang}</button>
        </div>
        <div className="ax-brand-body">
        <div className="ax-brand-copy">
          <h1>{text.headline}</h1>
          <p>{text.support}</p>
        </div>
        <div className="ax-stage" aria-hidden="true">
          <article className="ax-queue">
            <header><span>{text.file}</span><b>2</b></header>
            <p className="ax-queue-class">{text.klass}</p>
            <p className="ax-queue-row"><i>A</i><span>Amina<small>{text.klass}</small></span><em className="on">{text.ready}</em></p>
            <p className="ax-queue-row"><i className="alt">Y</i><span>Youssef<small>{text.klass}</small></span><em>{text.preparing}</em></p>
          </article>
          <p className="ax-chip"><i />Amina · {text.ready}</p>
          <article className="ax-pickup">
            <p>{text.pickup}</p>
            <strong>{text.pickupBody}</strong>
            <span>{text.klass}</span>
          </article>
        </div>
        <p className="ax-caption">{text.caption}</p>
        </div>
      </aside>
      <section className="ax-pane">
        {registered ? (
          <div className="ax-onboard">
            <div className="ax-onboard-head">
              <p className="ax-kicker ax-onboard-kicker">{text.kicker}</p>
              <p className="ax-account">{text.account} <Link href="/login">{text.login}</Link></p>
            </div>
            <h2>{text.pendingTitle}</h2>
            <p className="ax-onboard-lede">{text.pendingBody}</p>
            <TurnstileField action="register" unavailable={text.captchaUnavailable} failed={text.captchaFailed} onToken={(token) => setFields((current) => ({ ...current, turnstileToken: token }))} />
            <div className="ax-actions">
              <button className="ax-back" type="button" disabled={pending || !fields.turnstileToken} onClick={() => {
                if (pendingRef.current || !fields.turnstileToken) return;
                pendingRef.current = true;
                setPending(true);
                setError(null);
                void resendCenterRegistration(fields.email.trim(), fields.turnstileToken)
                  .then(() => setError(text.resent))
                  .catch((caught: unknown) => setError(authFailureKind(caught as ApiError) === 'delivery' ? text.delivery : text.failed))
                  .finally(() => { pendingRef.current = false; setPending(false); });
              }}>{pending ? text.resending : text.resend}</button>
              <Link className="ax-btn" href="/login">{text.login}</Link>
            </div>
          </div>
        ) : (
        <form
          className="ax-onboard"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (step === 1) next();
            else void submit();
          }}
        >
          <div className="ax-onboard-head">
            <p className="ax-kicker ax-onboard-kicker">{text.kicker}</p>
            <p className="ax-account">{text.account} <Link href="/login">{text.login}</Link></p>
          </div>
          <p className="ax-account"><Link href="/register/parent">{text.parent}</Link></p>
          <h2>{text.title}</h2>
          <p className="ax-onboard-lede">{text.lede}</p>
          <ol className="ax-steps" data-step={step}>
            <li className={step === 1 ? 'current' : 'done'}>
              <button type="button" aria-current={step === 1 ? 'step' : undefined} onClick={() => { setError(null); setIssues({}); setStep(1); }}>
                <span>01</span>
                {text.stepCenter}
              </button>
            </li>
            <li className={step === 2 ? 'current' : 'upcoming'}>
              <button type="button" aria-current={step === 2 ? 'step' : undefined} disabled={step === 1} onClick={next}>
                <span>02</span>
                {text.stepAdmin}
              </button>
            </li>
          </ol>
          <div className="ax-step-body" key={step}>
          {step === 1 ? (
            <div className="ax-fields">
              <Field span label={text.name} value={fields.centerName} message={issueText(issues.centerName, text)} onBlur={(value) => blur('centerName', value)} onChange={(value) => set('centerName', value)} />
              <Field label={text.centerEmail} type="email" dir="ltr" value={fields.centerEmail} message={issueText(issues.centerEmail, text)} onBlur={(value) => blur('centerEmail', value)} onChange={(value) => set('centerEmail', value)} />
              <Field label={text.phone} dir="ltr" value={fields.centerPhone} message={issueText(issues.centerPhone, text)} onBlur={(value) => blur('centerPhone', value)} onChange={(value) => set('centerPhone', value)} />
              <Field label={text.city} value={fields.city} message={issueText(issues.city, text)} onBlur={(value) => blur('city', value)} onChange={(value) => set('city', value)} />
              <Field label={text.address} value={fields.addressLine} message={issueText(issues.addressLine, text)} onBlur={(value) => blur('addressLine', value)} onChange={(value) => set('addressLine', value)} />
            </div>
          ) : (
            <div className="ax-fields">
              <Field label={text.first} value={fields.firstName} message={issueText(issues.firstName, text)} autoComplete="given-name" onBlur={(value) => blur('firstName', value)} onChange={(value) => set('firstName', value)} />
              <Field label={text.last} value={fields.lastName} message={issueText(issues.lastName, text)} autoComplete="family-name" onBlur={(value) => blur('lastName', value)} onChange={(value) => set('lastName', value)} />
              <Field label={text.email} type="email" dir="ltr" value={fields.email} message={issueText(issues.email, text)} autoComplete="username" onBlur={(value) => blur('email', value)} onChange={(value) => set('email', value)} />
              <Field label={text.adminPhone} dir="ltr" value={fields.phone} message={issueText(issues.phone, text)} onBlur={(value) => blur('phone', value)} onChange={(value) => set('phone', value)} />
              <Field label={text.password} type="password" dir="ltr" hint={text.policy} value={fields.password} message={issueText(issues.password, text)} autoComplete="new-password" reveal={{ shown: showPassword, show: text.show, hide: text.hide, onToggle: () => setShowPassword((value) => !value) }} onBlur={(value) => blur('password', value)} onChange={(value) => set('password', value)} />
              <p className="ax-note" aria-live="polite">{fields.password ? (passwordStrength(fields.password, fields.email) === 'strong' ? text.strengthStrong : passwordStrength(fields.password, fields.email) === 'medium' ? text.strengthMedium : text.strengthWeak) : text.policy}</p>
              <Field label={text.confirm} type="password" dir="ltr" value={fields.confirmPassword} message={issueText(issues.confirmPassword, text)} autoComplete="new-password" reveal={{ shown: showConfirm, show: text.show, hide: text.hide, onToggle: () => setShowConfirm((value) => !value) }} onBlur={(value) => blur('confirmPassword', value)} onChange={(value) => set('confirmPassword', value)} />
              <label className="ax-span ax-check">
                <input type="checkbox" checked={fields.acceptedTerms} onChange={(event) => setFields((current) => ({ ...current, acceptedTerms: event.target.checked }))} />
                <span>{text.terms} <Link href="/terms">{text.termsLink}</Link> · <Link href="/privacy">{text.privacyLink}</Link></span>
              </label>
              {issues.acceptedTerms ? <p className="ax-error" role="alert">{text.requiredField}</p> : null}
              <TurnstileField action="register" unavailable={text.captchaUnavailable} failed={text.captchaFailed} onToken={(token) => setFields((current) => ({ ...current, turnstileToken: token }))} />
            </div>
          )}
          </div>
          {Object.keys(issues).length > 1 ? (
            <div className="ax-error" role="alert">
              <p>{text.summary}</p>
              <ul>{Object.entries(issues).map(([key, issue]) => <li key={key}>{issueText(issue, text)}</li>)}</ul>
            </div>
          ) : null}
          {error ? <p className="ax-error" role="alert">{error}</p> : null}
          <div className="ax-actions">
            <button className="ax-btn" type="submit" disabled={pending} aria-busy={pending}>{pending ? text.sending : step === 1 ? text.continue : text.submit}</button>
            {step === 2 ? <button className="ax-back" type="button" disabled={pending} onClick={() => { setError(null); setIssues({}); setStep(1); }}>{text.back}</button> : null}
          </div>
          {step === 2 ? <p className="ax-note">{text.note}</p> : null}
        </form>
        )}
      </section>
    </main>
  );
}
