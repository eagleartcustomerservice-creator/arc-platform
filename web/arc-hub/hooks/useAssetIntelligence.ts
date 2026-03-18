'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { AssetIntelligenceData } from '../lib/assetIntelTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseAssetIntelResult {
  data: AssetIntelligenceData | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useAssetIntelligence(assetId: string): UseAssetIntelResult {
  const [data, setData] = useState<AssetIntelligenceData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    if (!assetId) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/asset/${encodeURIComponent(assetId)}/intelligence`, { headers, signal: controller.signal });
      if (res.status === 404) { setError('Asset not found'); return; }
      const json = await res.json();
      if (json.ok) setData(json.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [assetId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { data, isLoading, error, refresh: fetchData };
}
