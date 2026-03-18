'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ForumThread, ForumCategory, EntityType } from '../lib/forumTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface ThreadFilters {
  category?: ForumCategory;
  entityType?: EntityType;
  entityId?: string;
  isQuestion?: boolean;
  page?: number;
  limit?: number;
}

interface UseForumThreadsResult {
  threads: ForumThread[];
  total: number;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  createThread: (category: ForumCategory, title: string, body: string, isQuestion: boolean, entityType?: EntityType, entityId?: string) => Promise<boolean>;
}

export function useForumThreads(filters: ThreadFilters = {}): UseForumThreadsResult {
  const [threads, setThreads] = useState<ForumThread[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const filtersKey = JSON.stringify(filters);

  const fetchThreads = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const params = new URLSearchParams();
      if (filters.category) params.set('category', filters.category);
      if (filters.entityType) params.set('entity_type', filters.entityType);
      if (filters.entityId) params.set('entity_id', filters.entityId);
      if (filters.isQuestion != null) params.set('is_question', filters.isQuestion ? '1' : '0');
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      const qs = params.toString();
      const res = await fetch(`${API_BASE}/v1/hub/forum/threads${qs ? `?${qs}` : ''}`, { headers, signal: controller.signal });
      const json = await res.json();
      if (json.ok) {
        setThreads(json.data.threads ?? json.data);
        setTotal(json.data.total ?? 0);
      } else {
        setError(json.error ?? 'Failed to load threads');
      }
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersKey]);

  useEffect(() => { fetchThreads(); }, [fetchThreads]);

  const createThread = useCallback(async (
    category: ForumCategory, title: string, body: string, isQuestion: boolean,
    entityType?: EntityType, entityId?: string,
  ): Promise<boolean> => {
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/v1/hub/forum/threads`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ category, title, body, is_question: isQuestion, entity_type: entityType, entity_id: entityId }),
      });
      const json = await res.json();
      if (json.ok) { fetchThreads(); return true; }
      setError(json.error ?? 'Failed to create thread');
      return false;
    } catch (err: unknown) {
      setError((err as Error).message);
      return false;
    }
  }, [fetchThreads]);

  return { threads, total, isLoading, error, refresh: fetchThreads, createThread };
}
