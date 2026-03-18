'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { DiscoveryAsset, DiscoveryTab } from '../lib/discoveryTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseDiscoveryResult {
  assets: DiscoveryAsset[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useDiscovery(tab: DiscoveryTab = 'trending', limit = 20): UseDiscoveryResult {
  const [assets, setAssets] = useState<DiscoveryAsset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/discover?type=${tab}&limit=${limit}`, { headers, signal: controller.signal });
      const json = await res.json();
      if (json.ok) setAssets(json.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [tab, limit]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { assets, isLoading, error, refresh: fetchData };
}
