import type { Metadata } from 'next';
import { Caveat, IBM_Plex_Sans_Arabic, Inter, Nunito, Poppins } from 'next/font/google';
import { headers } from 'next/headers';
import Script from 'next/script';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-latin' });
const display = Nunito({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-display' });
const desk = Poppins({ subsets: ['latin'], weight: ['500', '600', '700'], variable: '--font-desk' });
const script = Caveat({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-script' });
const arabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '600', '700'],
  variable: '--font-arabic',
});

export const metadata: Metadata = {
  title: 'Wasli',
  description: 'Student pickup coordination for tutoring centers.',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') || undefined;
  return (
    <html lang="fr" className={`${inter.variable} ${display.variable} ${desk.variable} ${script.variable} ${arabic.variable}`} suppressHydrationWarning>
      <body>
        <Script id="wasli-locale" nonce={nonce} strategy="beforeInteractive">{`
          (function () {
            try {
              var key = 'wasli.dash.locale';
              var stored = null;
              try { stored = window.sessionStorage.getItem(key); } catch (e) {}
              if (stored === 'ar' || stored === 'fr') document.cookie = key + '=' + stored + '; Path=/; SameSite=Lax';
              var locale = stored === 'ar' || stored === 'fr' ? stored : null;
              if (!locale) {
                var prefix = key + '=';
                var parts = document.cookie ? document.cookie.split('; ') : [];
                for (var i = 0; i < parts.length; i++) {
                  if (parts[i].indexOf(prefix) === 0) { locale = parts[i].slice(prefix.length); break; }
                }
              }
              var path = location.pathname;
              if (locale !== 'ar' && locale !== 'fr') return;
              if (path !== '/app' && path.indexOf('/app/') !== 0) return;
              document.documentElement.lang = locale;
              document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
            } catch (e) {}
          })();
        `}</Script>
        {children}
      </body>
    </html>
  );
}
