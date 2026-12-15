'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { readSession, staffGet, staffWrite } from '@/lib/api';
import { staffFeedback } from './feedback';
import { useDash } from './locale';
import { useToast } from './toast';

export function useRecords<T>(path: string) {
  const { text } = useDash();
  const toast = useToast();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const request = useRef(0);
  const busy = useRef(false);

  const reload = useCallback(() => {
    if (!path) {
      ++request.current;
      setLoading(false);
      setError(null);
      return;
    }
    const id = ++request.current;
    setError(null);
    setLoading(true);
    staffGet<T>(path)
      .then((value) => {
        if (request.current !== id) return;
        setData(value);
        setLoadedPath(path);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (request.current !== id) return;
        setError(staffFeedback(caught, text, text.actionFailed));
        setLoading(false);
      });
  }, [path, text]);

  useEffect(() => {
    if (!readSession()) return;
    reload();
  }, [reload]);

  const clearError = useCallback(() => setFormError(''), []);

  async function mutate(target: string, method: 'POST' | 'PATCH' | 'DELETE', body?: unknown, success?: string): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setFormError('');
    try {
      await staffWrite(target, method, body);
      const title = success ?? (method === 'DELETE' ? text.toastRemoved : method === 'POST' ? text.toastCreated : text.toastUpdated);
      toast.success(title);
      reload();
      return true;
    } catch (caught) {
      const message = staffFeedback(caught, text);
      setFormError(message);
      toast.error(text.toastFailed, message === text.toastFailed ? undefined : message);
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return { data, error, formError, pending, loading, loadedPath, reload, mutate, clearError };
}

export function useAdmin(): boolean | null {
  const [admin, setAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    const raw = sessionStorage.getItem('wasli.user');
    const roles = raw ? (JSON.parse(raw) as { roles?: string[] }).roles : [];
    setAdmin(roles?.includes('CENTER_ADMIN') ?? false);
  }, []);
  return admin;
}
