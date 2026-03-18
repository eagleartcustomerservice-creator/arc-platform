'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { LicensingRight, LicensingStats, LicensingDeal, DealsSummary, LicensingDiscoverFilters } from '../lib/licensingTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseLicensingDiscoveryResult {
  rights: LicensingRight[];
  total: number;
  stats: LicensingStats | null;
  deals: LicensingDeal[];
  dealsSummary: DealsSummary | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  setFilters: (f: LicensingDiscoverFilters) => void;
}

export function useLicensingDiscovery(initialFilters?: LicensingDiscoverFilters): UseLicensingDiscoveryResult {
  const [filters, setFilters] = useState<LicensingDiscoverFilters>(initialFilters ?? {});
  const [rights, setRights] = useState<LicensingRight[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<LicensingStats | null>(null);
  const [deals, setDeals] = useState<LicensingDeal[]>([]);
  const [dealsSummary, setDealsSummary] = useState<DealsSummary | null>(null);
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

      const params = new URLSearchParams();
      if (filters.rightType) params.set('rightType', filters.rightType);
      if (filters.territory) params.set('territory', filters.territory);
      if (filters.minPrice != null) params.set('minPrice', String(filters.minPrice));
      if (filters.maxPrice != null) params.set('maxPrice', String(filters.maxPrice));
      if (filters.page) params.set('page', String(filters.page));
      if (filters.limit) params.set('limit', String(filters.limit));
      const qs = params.toString() ? `?${params.toString()}` : '';

      const [rightsRes, statsRes, dealsRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/licensing/discover${qs}`, opts),
        fetch(`${API_BASE}/v1/hub/licensing/stats`, opts),
        fetch(`${API_BASE}/v1/hub/licensing/deals/recent?limit=10`, opts),
      ]);
      const [rightsJson, statsJson, dealsJson] = await Promise.all([
        rightsRes.json(), statsRes.json(), dealsRes.json(),
      ]);
      if (rightsJson.ok) {
        setRights(rightsJson.data.rights);
        setTotal(rightsJson.data.total);
        setDealsSummary(rightsJson.data.deals_summary ?? null);
      }
      if (statsJson.ok) setStats(statsJson.data);
      if (dealsJson.ok) setDeals(dealsJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return { rights, total, stats, deals, dealsSummary, isLoading, error, refresh: fetchAll, setFilters };
}
