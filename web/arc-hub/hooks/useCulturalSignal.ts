'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { CulturalScore, CulturalLeaderboardEntry, ScoreHistoryEntry, Endorsement, InstitutionalPartner } from '../lib/culturalSignalTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseCulturalLeaderboardResult {
  entries: CulturalLeaderboardEntry[];
  partners: InstitutionalPartner[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useCulturalLeaderboard(limit = 20): UseCulturalLeaderboardResult {
  const [entries, setEntries] = useState<CulturalLeaderboardEntry[]>([]);
  const [partners, setPartners] = useState<InstitutionalPartner[]>([]);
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
      const [lbRes, partRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/cultural/leaderboard?limit=${limit}`, opts),
        fetch(`${API_BASE}/v1/hub/cultural/partners`, opts),
      ]);
      const [lbJson, partJson] = await Promise.all([lbRes.json(), partRes.json()]);
      if (lbJson.ok) setEntries(lbJson.data);
      if (partJson.ok) setPartners(partJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [limit]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return { entries, partners, isLoading, error, refresh: fetchAll };
}

interface UseCulturalScoreResult {
  score: CulturalScore | null;
  history: ScoreHistoryEntry[];
  endorsements: Endorsement[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useCulturalScore(masterId: string | null): UseCulturalScoreResult {
  const [score, setScore] = useState<CulturalScore | null>(null);
  const [history, setHistory] = useState<ScoreHistoryEntry[]>([]);
  const [endorsements, setEndorsements] = useState<Endorsement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchAll = useCallback(async () => {
    if (!masterId) { setIsLoading(false); return; }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const opts = { headers, signal: controller.signal };
      const [scoreRes, histRes, endRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/cultural/${masterId}`, opts),
        fetch(`${API_BASE}/v1/hub/cultural/${masterId}/history?limit=50`, opts),
        fetch(`${API_BASE}/v1/hub/cultural/${masterId}/endorsements`, opts),
      ]);
      const [scoreJson, histJson, endJson] = await Promise.all([
        scoreRes.json(), histRes.json(), endRes.json(),
      ]);
      if (scoreJson.ok) setScore(scoreJson.data);
      if (histJson.ok) setHistory(histJson.data);
      if (endJson.ok) setEndorsements(endJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [masterId]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return { score, history, endorsements, isLoading, error, refresh: fetchAll };
}
