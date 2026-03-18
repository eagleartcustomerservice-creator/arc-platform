'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { ArchivedAsset, PrintJob, ArchiveStats } from '../lib/archiveTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseArchiveResult {
  assets: ArchivedAsset[];
  totalAssets: number;
  printJobs: PrintJob[];
  stats: ArchiveStats | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useArchive(): UseArchiveResult {
  const [assets, setAssets] = useState<ArchivedAsset[]>([]);
  const [totalAssets, setTotalAssets] = useState(0);
  const [printJobs, setPrintJobs] = useState<PrintJob[]>([]);
  const [stats, setStats] = useState<ArchiveStats | null>(null);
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
      const [aRes, jRes, sRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/archive/assets?limit=50`, opts),
        fetch(`${API_BASE}/v1/hub/archive/print-jobs?limit=50`, opts),
        fetch(`${API_BASE}/v1/hub/archive/stats`, opts),
      ]);
      const [aJson, jJson, sJson] = await Promise.all([aRes.json(), jRes.json(), sRes.json()]);
      if (aJson.ok) { setAssets(aJson.data.items); setTotalAssets(aJson.data.total); }
      if (jJson.ok) setPrintJobs(jJson.data);
      if (sJson.ok) setStats(sJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally { setIsLoading(false); }
  }, []);

  useEffect(() => { fetch_(); }, [fetch_]);

  return { assets, totalAssets, printJobs, stats, isLoading, error, refresh: fetch_ };
}
