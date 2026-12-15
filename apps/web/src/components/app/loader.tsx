'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { readSession, staffGet } from '@/lib/api';
import { staffFeedback } from './feedback';
import { useDash } from './locale';
import { ErrorState } from './ui';

export function Remote<T>({
  path,
  skeleton,
  refreshMs,
  render,
}: {
  path: string;
  skeleton: ReactNode;
  refreshMs?: number;
  render: (data: T, reload: () => void) => ReactNode;
}) {
  const { text } = useDash();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const flight = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    if (!readSession()) return () => { active = false; };
    flight.current?.abort();
    const controller = new AbortController();
    flight.current = controller;
    setLoading(true);
    setError(null);
    staffGet<T>(path, controller.signal)
      .then((value) => {
        if (active) setData(value);
      })
      .catch((caught: unknown) => {
        if (!active || isAbort(caught)) return;
        if (process.env.NODE_ENV === 'development') console.error(caught);
        setError(staffFeedback(caught, text, text.serviceUnavailable));
      })
      .finally(() => {
        if (flight.current === controller) flight.current = null;
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
      if (flight.current === controller) flight.current = null;
    };
  }, [path, attempt, text]);

  useEffect(() => {
    if (!refreshMs || !readSession()) return undefined;
    let stopped = false;
    let current: AbortController | null = null;
    const timer = window.setInterval(() => {
      if (stopped || flight.current) return;
      const controller = new AbortController();
      current = controller;
      flight.current = controller;
      staffGet<T>(path, controller.signal)
        .then((value) => {
          if (!stopped) setData(value);
        })
        .catch((caught: unknown) => {
          if (process.env.NODE_ENV === 'development' && !isAbort(caught)) console.error(caught);
        })
        .finally(() => {
          if (flight.current === controller) flight.current = null;
        });
    }, refreshMs);
    return () => {
      stopped = true;
      current?.abort();
      if (flight.current === current) flight.current = null;
      window.clearInterval(timer);
    };
  }, [path, refreshMs]);

  function retry(): void {
    setAttempt((value) => value + 1);
  }

  if (error && !data) return <ErrorState message={error} retry={text.retry} onRetry={retry} />;
  if (loading && !data) return skeleton;
  if (!data) return skeleton;
  return <>{render(data, retry)}</>;
}

function isAbort(caught: unknown): boolean {
  return caught instanceof Error && caught.name === 'AbortError';
}
