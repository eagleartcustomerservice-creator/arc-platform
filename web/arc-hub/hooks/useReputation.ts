'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ReputationScore, ReputationHistoryEntry } from '../lib/reputationTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseReputationResult {
  score: ReputationScore | null;
  history: ReputationHistoryEntry[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useReputation(personId: string | null): UseReputationResult {
  const [score, setScore] = useState<ReputationScore | null>(null);
  const [history, setHistory] = useState<ReputationHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchReputation = useCallback(async () => {
    if (!personId) { setIsLoading(false); return; }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const opts = { headers, signal: controller.signal };

      const [scoreRes, histRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/reputation/${personId}`, opts),
        fetch(`${API_BASE}/v1/hub/reputation/${personId}/history?limit=50`, opts),
      ]);
      const [scoreJson, histJson] = await Promise.all([scoreRes.json(), histRes.json()]);

      if (scoreJson.ok) setScore(scoreJson.data);
      if (histJson.ok) setHistory(histJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [personId]);

  useEffect(() => { fetchReputation(); }, [fetchReputation]);

  return { score, history, isLoading, error, refresh: fetchReputation };
}
