'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { NegotiationOffer, NegotiationStats } from '../lib/negotiationTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const getHeaders = () => {
  const token = localStorage.getItem('arc_access_token');
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
};

export function useMyOffers() {
  const [offers, setOffers] = useState<NegotiationOffer[]>([]);
  const [stats, setStats] = useState<NegotiationStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetch_ = useCallback(async () => {
    abortRef.current?.abort();
    const c = new AbortController();
    abortRef.current = c;
    setIsLoading(true);
    setError(null);
    try {
      const headers = getHeaders();
      const [offersRes, statsRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/negotiations/my-offers?limit=50`, { headers, signal: c.signal }),
        fetch(`${API_BASE}/v1/hub/negotiations/stats`, { headers, signal: c.signal }),
      ]);
      const [offersJson, statsJson] = await Promise.all([offersRes.json(), statsRes.json()]);
      if (offersJson.ok) setOffers(offersJson.data);
      if (statsJson.ok) setStats(statsJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally { setIsLoading(false); }
  }, []);

  useEffect(() => { fetch_(); }, [fetch_]);

  const respondToOffer = useCallback(async (offerId: string, action: 'accept' | 'reject') => {
    const res = await fetch(`${API_BASE}/v1/hub/negotiations/offers/${offerId}/respond`, {
      method: 'POST', headers: getHeaders(), body: JSON.stringify({ action }),
    });
    const json = await res.json();
    if (json.ok) fetch_();
    return json.ok;
  }, [fetch_]);

  const withdrawOffer = useCallback(async (offerId: string) => {
    const res = await fetch(`${API_BASE}/v1/hub/negotiations/offers/${offerId}`, {
      method: 'DELETE', headers: getHeaders(),
    });
    const json = await res.json();
    if (json.ok) fetch_();
    return json.ok;
  }, [fetch_]);

  return { offers, stats, isLoading, error, refresh: fetch_, respondToOffer, withdrawOffer };
}
