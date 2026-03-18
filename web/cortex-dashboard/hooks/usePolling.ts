'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

/**
 * Poll an async function at a fixed interval.
 * Returns { data, error, loading, refresh }.
 *
 * On error, keeps the last successful data so the UI doesn't flash empty.
 */
export function usePolling<T>(
  fetcher: () => Promise<T>,
  intervalMs = 5000,
): { data: T | null; error: string | null; loading: boolean; refresh: () => void } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const doFetch = useCallback(async () => {
    try {
      const result = await fetcherRef.current();
      setData(result);
      setError(null);
    } catch (err: unknown) {
      const message = (err as Error).message ?? 'Unknown error';
      setError(message);
      // Keep previous data so the UI doesn't flash empty on transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    doFetch();
    timerRef.current = setInterval(doFetch, intervalMs);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [doFetch, intervalMs]);

  return { data, error, loading, refresh: doFetch };
}
