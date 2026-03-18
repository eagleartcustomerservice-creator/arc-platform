'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ForumThread, ForumCategory } from '../lib/types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseThreadsFilters {
  category?: ForumCategory;
  isQuestion?: boolean;
}

interface UseThreadsResult {
  threads: ForumThread[];
  total: number;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  createThread: (category: ForumCategory, title: string, body: string, isQuestion?: boolean) => Promise<boolean>;
}

export function useThreads(filters: UseThreadsFilters = {}): UseThreadsResult {
  const [threads, setThreads] = useState<ForumThread[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const filterKey = JSON.stringify(filters);

  const fetch_ = useCallback(async () => {
    abortRef.current?.abort();
    const c = new AbortController();
    abortRef.current = c;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const params = new URLSearchParams({ limit: '50' });
      if (filters.category) params.set('category', filters.category);
      if (filters.isQuestion) params.set('is_question', '1');
      const res = await fetch(`${API_BASE}/v1/hub/forum/threads?${params}`, { headers, signal: c.signal });
      const json = await res.json();
      if (json.ok) {
        const data = json.data;
        setThreads(data.threads ?? data ?? []);
        setTotal(data.total ?? (data.threads ?? data ?? []).length);
      }
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [filterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { fetch_(); }, [fetch_]);

  const createThread = useCallback(async (category: ForumCategory, title: string, body: string, isQuestion = false) => {
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/v1/hub/forum/threads`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ category, title, body, is_question: isQuestion }),
      });
      const json = await res.json();
      if (json.ok) { fetch_(); return true; }
      return false;
    } catch { return false; }
  }, [fetch_]);

  return { threads, total, isLoading, error, refresh: fetch_, createThread };
}
