'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { DeveloperStats, UsageSummary, TopDeveloper, WebhookEndpoint } from '../lib/developerTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseDeveloperEcosystemResult {
  stats: DeveloperStats | null;
  usage: UsageSummary | null;
  topDevelopers: TopDeveloper[];
  webhookHealth: { endpoints: WebhookEndpoint[]; delivery_stats: Record<string, number> } | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useDeveloperEcosystem(): UseDeveloperEcosystemResult {
  const [stats, setStats] = useState<DeveloperStats | null>(null);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [topDevelopers, setTopDevelopers] = useState<TopDeveloper[]>([]);
  const [webhookHealth, setWebhookHealth] = useState<{ endpoints: WebhookEndpoint[]; delivery_stats: Record<string, number> } | null>(null);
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
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const opts = { headers, signal: c.signal };
      const [sRes, uRes, tRes, wRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/developers/stats`, opts),
        fetch(`${API_BASE}/v1/hub/developers/usage`, opts),
        fetch(`${API_BASE}/v1/hub/developers/top?limit=10`, opts),
        fetch(`${API_BASE}/v1/hub/developers/webhooks`, opts),
      ]);
      const [sJson, uJson, tJson, wJson] = await Promise.all([sRes.json(), uRes.json(), tRes.json(), wRes.json()]);
      if (sJson.ok) setStats(sJson.data);
      if (uJson.ok) setUsage(uJson.data);
      if (tJson.ok) setTopDevelopers(tJson.data);
      if (wJson.ok) setWebhookHealth(wJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally { setIsLoading(false); }
  }, []);

  useEffect(() => { fetch_(); }, [fetch_]);

  return { stats, usage, topDevelopers, webhookHealth, isLoading, error, refresh: fetch_ };
}
