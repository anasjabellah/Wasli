'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

const brand = {
  fr: {
    lang: 'العربية',
    kicker: 'À la sortie',
    headline: 'La sortie des élèves, enfin organisée.',
    support: 'Parents, enseignants et réception suivent la même file.',
    caption: 'Aperçu d’interface. Les prénoms sont des exemples.',
    file: 'File',
    ready: 'Prêt',
    preparing: 'Préparation',
    klass: 'Maths 4e',
    pickup: 'Sortie',
    pickupBody: 'Amina est prête',
  },
  ar: {
    lang: 'Français',
    kicker: 'عند الخروج',
    headline: 'خروج التلاميذ، بتنظيم أخيرًا.',
    support: 'الأولياء والمعلمون والاستقبال يتابعون الصف نفسه.',
    caption: 'معاينة للواجهة. الأسماء أمثلة.',
    file: 'الصف',
    ready: 'جاهز',
    preparing: 'تحضير',
    klass: 'رياضيات',
    pickup: 'خروج',
    pickupBody: 'أمينة جاهزة',
  },
};

export function AuthGate({ locale, onLocale, children }: { locale: keyof typeof brand; onLocale: () => void; children: ReactNode }) {
  const text = brand[locale];
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  return (
    <main className={dir === 'rtl' ? 'ax ax-gate rtl' : 'ax ax-gate'} lang={locale} dir={dir}>
      <aside className="ax-gate-brand">
        <div className="ax-brand-top">
          <Link href="/" className="ax-logo"><span className="ax-mark">W</span> Wasli</Link>
          <button className="ax-lang" type="button" onClick={onLocale}>{text.lang}</button>
        </div>
        <div className="ax-gate-main">
          <div className="ax-gate-copy">
            <p className="ax-kicker">{text.kicker}</p>
            <h1>{text.headline}</h1>
            <p className="ax-gate-support">{text.support}</p>
          </div>
          <div className="ax-gate-art">
            <div className="ax-stage" aria-hidden="true">
              <article className="ax-queue">
                <header><span>{text.file}</span><b>2</b></header>
                <p className="ax-queue-class">{text.klass}</p>
                <p className="ax-queue-row"><i>A</i><span>Amina<small>{text.klass}</small></span><em className="on">{text.ready}</em></p>
                <p className="ax-queue-row"><i className="alt">Y</i><span>Youssef<small>{text.klass}</small></span><em>{text.preparing}</em></p>
              </article>
              <svg className="ax-gate-arrow" viewBox="0 0 72 28" aria-hidden="true">
                <path d="M4 14h52M44 6l14 8-14 8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <article className="ax-pickup">
                <p>{text.pickup}</p>
                <strong>{text.pickupBody}</strong>
                <span>{text.klass}</span>
              </article>
            </div>
            <p className="ax-caption">{text.caption}</p>
          </div>
        </div>
      </aside>
      <section className="ax-gate-pane">{children}</section>
    </main>
  );
}
