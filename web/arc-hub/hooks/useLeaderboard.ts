'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { LeaderboardEntry, ReputationDimension } from '../lib/reputationTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseLeaderboardResult {
  entries: LeaderboardEntry[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useLeaderboard(dimension: ReputationDimension = 'overall', limit = 20): UseLeaderboardResult {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchLeaderboard = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/reputation/leaderboard?dimension=${dimension}&limit=${limit}`, {
        headers,
        signal: controller.signal,
      });
      const json = await res.json();
      if (json.ok) setEntries(json.data);
      else setError(json.error ?? 'Failed to load leaderboard');
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [dimension, limit]);

  useEffect(() => { fetchLeaderboard(); }, [fetchLeaderboard]);

  return { entries, isLoading, error, refresh: fetchLeaderboard };
}
