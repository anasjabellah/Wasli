'use client';

import { useEffect, useState, type ReactNode } from 'react';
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

  useEffect(() => {
    let active = true;
    if (!readSession()) return () => { active = false; };
    setLoading(true);
    setError(null);
    staffGet<T>(path)
      .then((value) => {
        if (active) setData(value);
      })
      .catch((caught: unknown) => {
        if (active) setError(staffFeedback(caught, text, text.actionFailed));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path, attempt, text]);

  useEffect(() => {
    if (!refreshMs || !readSession()) return undefined;
    const timer = window.setInterval(() => {
      staffGet<T>(path)
        .then(setData)
        .catch(() => undefined);
    }, refreshMs);
    return () => window.clearInterval(timer);
  }, [path, refreshMs]);

  function retry(): void {
    setAttempt((value) => value + 1);
  }

  if (error && !data) return <ErrorState message={error} retry={text.retry} onRetry={retry} />;
  if (loading && !data) return skeleton;
  if (!data) return skeleton;
  return <>{render(data, retry)}</>;
}
