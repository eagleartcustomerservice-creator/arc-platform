'use client';

import { useState, useCallback } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface FetchOptions extends RequestInit {
  params?: Record<string, string>;
}

export function useApi() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = useCallback(async <T = any>(path: string, opts?: FetchOptions): Promise<T | null> => {
    setLoading(true);
    setError(null);
    try {
      let url = `${API}/v1/eagle/customer${path}`;
      if (opts?.params) {
        const qs = new URLSearchParams(opts.params).toString();
        url += `?${qs}`;
      }
      const res = await fetch(url, {
        ...opts,
        headers: {
          'Content-Type': 'application/json',
          ...opts?.headers,
        },
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || json?.message || `HTTP ${res.status}`);
        return null;
      }
      return json?.data ?? json;
    } catch (e: any) {
      setError(e.message);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const get = useCallback(<T = any>(path: string, params?: Record<string, string>) =>
    request<T>(path, { method: 'GET', params }), [request]);

  const post = useCallback(<T = any>(path: string, body?: any) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }), [request]);

  const patch = useCallback(<T = any>(path: string, body?: any) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }), [request]);

  const del = useCallback(<T = any>(path: string) =>
    request<T>(path, { method: 'DELETE' }), [request]);

  return { get, post, patch, del, loading, error };
}
