'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AuthGate } from '@/components/auth/auth-gate';
import '../../auth.css';

const copy = {
  fr: {
    title: 'Compte parent',
    lede: 'Un centre crée le compte et envoie une invitation. Le mot de passe se choisit depuis ce lien, puis la connexion ouvre l’espace du rôle accordé.',
    login: 'Se connecter',
    center: 'Inscrire un centre',
  },
  ar: {
    title: 'حساب ولي',
    lede: 'ينشئ المركز الحساب ويرسل دعوة. تُختار كلمة السر من الرابط، ثم يفتح الدخول فضاء الدور الممنوح.',
    login: 'دخول',
    center: 'تسجيل مركز',
  },
};

export default function ParentRegistrationPage() {
  const [locale, setLocale] = useState<keyof typeof copy>('fr');
  const text = copy[locale];
  return (
    <AuthGate locale={locale} onLocale={() => setLocale(locale === 'fr' ? 'ar' : 'fr')}>
      <div className="ax-gate-form">
        <h2>{text.title}</h2>
        <p className="ax-lede">{text.lede}</p>
        <Link className="ax-btn" href="/login">{text.login}</Link>
        <p className="ax-account"><Link href="/register">{text.center}</Link></p>
      </div>
    </AuthGate>
  );
}
