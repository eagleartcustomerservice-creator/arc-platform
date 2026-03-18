'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { FeedItem, FeedResponse } from '../lib/feedTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseFeedOptions {
  pageSize?: number;
  refreshInterval?: number;
  eventType?: string;
}

interface UseFeedResult {
  items: FeedItem[];
  total: number;
  isLoading: boolean;
  error: string | null;
  hasMore: boolean;
  loadMore: () => void;
  refresh: () => void;
}

export function useFeed(options: UseFeedOptions = {}): UseFeedResult {
  const { pageSize = 50, refreshInterval = 30000, eventType } = options;
  const [items, setItems] = useState<FeedItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchFeed = useCallback(async (reset = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const currentOffset = reset ? 0 : offset;
    setIsLoading(true);
    setError(null);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
      const params = new URLSearchParams({ limit: String(pageSize), offset: String(currentOffset) });
      if (eventType) params.set('event_type', eventType);
      const res = await fetch(`${API_BASE}/v1/hub/feed?${params}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Feed fetch failed: ${res.status}`);
      const json: FeedResponse = await res.json();
      if (json.ok && json.data) {
        if (reset || currentOffset === 0) { setItems(json.data.items); } else { setItems((prev) => [...prev, ...json.data.items]); }
        setTotal(json.data.total);
        if (reset) setOffset(0);
      }
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally { setIsLoading(false); }
  }, [offset, pageSize, eventType]);

  useEffect(() => { fetchFeed(true); }, [eventType]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!refreshInterval) return;
    const id = setInterval(() => fetchFeed(true), refreshInterval);
    return () => clearInterval(id);
  }, [refreshInterval, fetchFeed]);

  const loadMore = useCallback(() => { const next = offset + pageSize; setOffset(next); fetchFeed(false); }, [offset, pageSize, fetchFeed]);
  const refresh = useCallback(() => { setOffset(0); fetchFeed(true); }, [fetchFeed]);

  return { items, total, isLoading, error, hasMore: items.length < total, loadMore, refresh };
}
