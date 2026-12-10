'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';
import { useDash } from './locale';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

type ToastItem = {
  id: number;
  key: string;
  tone: ToastTone;
  title: string;
  description?: string;
  leaving: boolean;
};

type ToastApi = {
  push: (tone: ToastTone, title: string, description?: string) => void;
  dismiss: (id: number) => void;
  items: ToastItem[];
};

const ToastContext = createContext<ToastApi | null>(null);
const lifetimeMs = 5200;
const exitMs = 180;

export function toastKey(tone: string, title: string, description?: string): string {
  return `${tone}\u0000${title}\u0000${description ?? ''}`;
}

export function isDuplicateToast(items: { key: string; leaving: boolean }[], key: string): boolean {
  return items.some((item) => item.key === key && !item.leaving);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, number>());
  const nextId = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
  }, []);

  const api = useMemo<ToastApi>(() => {
    function remove(id: number): void {
      const pending = timers.current.get(id);
      if (pending) window.clearTimeout(pending);
      timers.current.delete(id);
      setItems((current) => current.filter((item) => item.id !== id));
    }

    function dismiss(id: number): void {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) {
        remove(id);
        return;
      }
      setItems((current) => current.map((item) => (item.id === id ? { ...item, leaving: true } : item)));
      const existing = timers.current.get(id);
      if (existing) window.clearTimeout(existing);
      timers.current.set(id, window.setTimeout(() => remove(id), exitMs));
    }

    function arm(id: number): void {
      const existing = timers.current.get(id);
      if (existing) window.clearTimeout(existing);
      timers.current.set(id, window.setTimeout(() => dismiss(id), lifetimeMs));
    }

    function push(tone: ToastTone, title: string, description?: string): void {
      const key = toastKey(tone, title, description);
      const visible = itemsRef.current.find((item) => item.key === key && !item.leaving);
      if (visible) {
        arm(visible.id);
        return;
      }
      const id = ++nextId.current;
      setItems((current) => {
        if (isDuplicateToast(current, key)) return current;
        return [...current, { id, key, tone, title, description, leaving: false }].slice(-4);
      });
      arm(id);
    }

    return { push, dismiss, items };
  }, [items]);

  return <ToastContext.Provider value={api}>{children}</ToastContext.Provider>;
}

export function useToast() {
  const api = useContext(ToastContext);
  return {
    success: (title: string, description?: string) => api?.push('success', title, description),
    error: (title: string, description?: string) => api?.push('error', title, description),
    warning: (title: string, description?: string) => api?.push('warning', title, description),
    info: (title: string, description?: string) => api?.push('info', title, description),
  };
}

const toastIcon = {
  success: 'check',
  error: 'alert',
  warning: 'alert',
  info: 'info',
} as const;

export function ToastViewport() {
  const api = useContext(ToastContext);
  const { text } = useDash();
  if (!api || api.items.length === 0 || typeof document === 'undefined') return null;
  return createPortal(
    <div className={text.dir === 'rtl' ? 'dk-toasts rtl' : 'dk-toasts'} dir={text.dir} role="region" aria-label={text.notifications}>
      {api.items.map((item) => (
        <article key={item.id} className={item.leaving ? `dk-toast ${item.tone} out` : `dk-toast ${item.tone}`} role={item.tone === 'error' ? 'alert' : 'status'}>
          <span className="dk-toast-icon">
            <Icon name={toastIcon[item.tone]} size={16} />
          </span>
          <span>
            <strong>{item.title}</strong>
            {item.description ? <p>{item.description}</p> : null}
          </span>
          <button type="button" aria-label={text.closeToast} onClick={() => api.dismiss(item.id)}>
            <Icon name="close" size={14} />
          </button>
        </article>
      ))}
    </div>,
    document.body,
  );
}
