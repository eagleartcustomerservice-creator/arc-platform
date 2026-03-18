'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { MarketOverview, DailyTrend, TopArtist, EditionDistribution } from '../lib/marketTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseMarketResult {
  overview: MarketOverview | null;
  trends: DailyTrend[];
  topArtists: TopArtist[];
  editions: EditionDistribution[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useMarketIntelligence(days = 30): UseMarketResult {
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [trends, setTrends] = useState<DailyTrend[]>([]);
  const [topArtists, setTopArtists] = useState<TopArtist[]>([]);
  const [editions, setEditions] = useState<EditionDistribution[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchAll = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const opts = { headers, signal: controller.signal };

      const [ovRes, trRes, taRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/market/overview`, opts),
        fetch(`${API_BASE}/v1/hub/market/trends?days=${days}`, opts),
        fetch(`${API_BASE}/v1/hub/market/top-artists?limit=10`, opts),
      ]);

      const [ovJson, trJson, taJson] = await Promise.all([ovRes.json(), trRes.json(), taRes.json()]);

      if (ovJson.ok) setOverview(ovJson.data);
      if (trJson.ok) setTrends(trJson.data);
      if (taJson.ok) setTopArtists(taJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [days]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return { overview, trends, topArtists, editions, isLoading, error, refresh: fetchAll };
}
