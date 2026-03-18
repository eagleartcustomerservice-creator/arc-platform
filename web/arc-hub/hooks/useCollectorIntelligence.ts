'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { PortfolioData, ActivityEvent } from '../lib/collectorTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseCollectorResult {
  portfolio: PortfolioData | null;
  activity: ActivityEvent[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useCollectorIntelligence(): UseCollectorResult {
  const [portfolio, setPortfolio] = useState<PortfolioData | null>(null);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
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

      const [portRes, actRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/collector/portfolio`, opts),
        fetch(`${API_BASE}/v1/hub/collector/activity?limit=50`, opts),
      ]);

      const [portJson, actJson] = await Promise.all([portRes.json(), actRes.json()]);

      if (portJson.ok) setPortfolio(portJson.data);
      if (actJson.ok) setActivity(actJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return { portfolio, activity, isLoading, error, refresh: fetchAll };
}
