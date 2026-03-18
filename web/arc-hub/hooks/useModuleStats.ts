'use client';

import { useState, useEffect } from 'react';
import { MODULES, type ModuleDef } from '../lib/moduleConfig';

export interface ModuleStats {
  requests: number;
  errors: number;
  avg_latency_ms: number;
  last_active: string | null;
}

export interface ModuleStatus extends ModuleDef {
  stats: ModuleStats;
  status: 'active' | 'idle';
}

const EMPTY_STATS: ModuleStats = { requests: 0, errors: 0, avg_latency_ms: 0, last_active: null };

export function useModuleStats(): { modules: ModuleStatus[]; isLoading: boolean } {
  const [statsMap, setStatsMap] = useState<Record<string, ModuleStats>>({});
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fetchStats() {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
        const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
        const res = await fetch(`${apiUrl}/v1/hub/modules/stats`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error(`${res.status}`);
        const data = await res.json();
        if (!cancelled && data.ok) {
          setStatsMap(data.modules);
        }
      } catch {
        // Silent fail — cards show 0 stats
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    fetchStats();
    const id = setInterval(fetchStats, 30_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const modules: ModuleStatus[] = MODULES.map((m) => ({
    ...m,
    stats: statsMap[m.id] ?? EMPTY_STATS,
    status: (statsMap[m.id]?.requests ?? 0) > 0 ? 'active' : 'idle',
  }));

  return { modules, isLoading };
}
