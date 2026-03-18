'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ArtistTierInfo, Milestone, FoundingRosterEntry, ProgramStats } from '../lib/foundingArtistTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseFoundingArtistResult {
  myTier: ArtistTierInfo | null;
  milestones: Milestone[];
  roster: FoundingRosterEntry[];
  stats: ProgramStats | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  enroll: () => Promise<boolean>;
}

export function useFoundingArtist(): UseFoundingArtistResult {
  const [myTier, setMyTier] = useState<ArtistTierInfo | null>(null);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [roster, setRoster] = useState<FoundingRosterEntry[]>([]);
  const [stats, setStats] = useState<ProgramStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const getHeaders = () => {
    const token = localStorage.getItem('arc_access_token');
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };

  const fetchAll = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const headers = getHeaders();
      const opts = { headers, signal: controller.signal };
      const [meRes, rosterRes, statsRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/founding/me`, opts),
        fetch(`${API_BASE}/v1/hub/founding/roster`, opts),
        fetch(`${API_BASE}/v1/hub/founding/stats`, opts),
      ]);
      const [meJson, rosterJson, statsJson] = await Promise.all([
        meRes.json(), rosterRes.json(), statsRes.json(),
      ]);
      if (meJson.ok && meJson.data) {
        setMyTier(meJson.data.tier_info);
        setMilestones(meJson.data.milestones ?? []);
      }
      if (rosterJson.ok) setRoster(rosterJson.data);
      if (statsJson.ok) setStats(statsJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const enroll = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/v1/hub/founding/enroll`, {
        method: 'POST',
        headers: getHeaders(),
      });
      const json = await res.json();
      if (json.ok) { fetchAll(); return true; }
      setError(json.error ?? 'Failed to enroll');
      return false;
    } catch (err: unknown) {
      setError((err as Error).message);
      return false;
    }
  }, [fetchAll]);

  return { myTier, milestones, roster, stats, isLoading, error, refresh: fetchAll, enroll };
}
