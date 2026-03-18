'use client';

import { useRef, useEffect } from 'react';

export interface ModuleStatsData {
  requests: number;
  errors: number;
  avg_latency_ms: number;
  last_active: string | null;
}

const EMPTY: Record<string, ModuleStatsData> = {};

export function useModuleStatsCortex(): React.MutableRefObject<Record<string, ModuleStatsData>> {
  const ref = useRef<Record<string, ModuleStatsData>>(EMPTY);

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
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data.ok) {
          ref.current = data.modules;
        }
      } catch {
        // Silent fail
      }
    }

    fetchStats();
    const id = setInterval(fetchStats, 30_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  return ref;
}
