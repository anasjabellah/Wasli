'use client';

import { useEffect, useRef } from 'react';

type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      action: 'login' | 'register';
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ) => string;
  remove: (widgetId: string) => void;
};

export function TurnstileField({
  action,
  unavailable,
  failed,
  onToken,
}: {
  action: 'login' | 'register';
  unavailable: string;
  failed: string;
  onToken: (token: string) => void;
}) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const slot = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!siteKey || !slot.current) return undefined;
    const nonce = document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce;
    let widgetId = '';
    let cancelled = false;
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    if (nonce) script.nonce = nonce;
    script.onload = () => {
      const turnstile = (window as Window & { turnstile?: TurnstileApi }).turnstile;
      if (cancelled || !turnstile || !slot.current) {
        onTokenRef.current('');
        return;
      }
      widgetId = turnstile.render(slot.current, {
        sitekey: siteKey,
        action,
        callback: (token) => onTokenRef.current(token),
        'expired-callback': () => onTokenRef.current(''),
        'error-callback': () => onTokenRef.current(''),
      });
    };
    script.onerror = () => onTokenRef.current('');
    document.head.appendChild(script);
    return () => {
      cancelled = true;
      const turnstile = (window as Window & { turnstile?: TurnstileApi }).turnstile;
      if (widgetId && turnstile) turnstile.remove(widgetId);
      script.remove();
    };
  }, [action, siteKey]);

  if (!siteKey) return <p className="ax-error" role="alert">{unavailable}</p>;
  return <div ref={slot} className="ax-turnstile" aria-label={failed} />;
}
