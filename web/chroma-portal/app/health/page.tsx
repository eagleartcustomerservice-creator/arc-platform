'use client';

import { useEffect, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

interface HealthCheck {
  ok: boolean;
  latency_ms?: number;
  provider?: string;
  error?: string;
}

interface HealthData {
  ok: boolean;
  status: string;
  uptime_seconds?: number;
  version?: string;
  checks?: Record<string, HealthCheck>;
}

export default function HealthPage() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [liveness, setLiveness] = useState<HealthData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  async function fetchHealth() {
    setIsLoading(true);
    setError(null);
    try {
      const [readyRes, liveRes] = await Promise.allSettled([
        api.health.ready(),
        api.health.live(),
      ]);
      setHealth(readyRes.status === 'fulfilled' ? readyRes.value : null);
      setLiveness(liveRes.status === 'fulfilled' ? liveRes.value : null);
      setLastRefresh(new Date());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch health data');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => { fetchHealth(); }, []);

  const checks = health?.checks ?? {};
  const checkEntries = Object.entries(checks);

  function formatUptime(seconds: number): string {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">System Health</h1>
          <p className="mt-1 text-sm text-arc-text-3">Real-time monitoring of ARC platform services</p>
        </div>
        <button
          onClick={fetchHealth}
          className="px-4 py-2 text-sm font-medium bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-2 hover:text-arc-text-1 hover:border-arc-border-2 transition-all"
        >
          Refresh
        </button>
      </header>

      {isLoading && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {error && <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">{error}</div>}

      {!isLoading && !error && (
        <>
          {/* Overall Status Banner */}
          <div className={`rounded-[var(--arc-radius-card)] p-5 flex items-center gap-4 border ${
            health?.ok ? 'bg-arc-success-dim/30 border-arc-success/20' : 'bg-arc-danger-dim/30 border-arc-danger/20'
          }`}>
            <div className={`w-4 h-4 rounded-full shrink-0 ${health?.ok ? 'bg-arc-success shadow-[0_0_8px_var(--arc-success)]' : 'bg-arc-danger shadow-[0_0_8px_var(--arc-danger)]'}`} />
            <div>
              <p className={`text-lg font-semibold ${health?.ok ? 'text-arc-success' : 'text-arc-danger'}`}>
                {health?.status || (health?.ok ? 'All Systems Operational' : 'System Degraded')}
              </p>
              <p className="text-xs text-arc-text-3 mt-0.5">
                Last checked: {lastRefresh.toLocaleTimeString()}
                {health?.version ? ` — v${health.version}` : ''}
              </p>
            </div>
          </div>

          {/* KPI row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Status', value: health?.ok ? 'Healthy' : 'Degraded', color: health?.ok ? 'text-arc-success' : 'text-arc-danger' },
              { label: 'Uptime', value: health?.uptime_seconds ? formatUptime(health.uptime_seconds) : '—', color: 'text-arc-text-1' },
              { label: 'Services', value: `${checkEntries.filter(([, c]) => c.ok).length}/${checkEntries.length}`, color: 'text-arc-gold-1' },
              { label: 'Liveness', value: liveness?.ok ? 'OK' : 'Down', color: liveness?.ok ? 'text-arc-success' : 'text-arc-danger' },
            ].map((stat) => (
              <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
                <p className={`text-xl font-display font-bold ${stat.color}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {/* Service Checks */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-arc-border-1">
              <h2 className="text-sm font-semibold text-arc-text-1 font-display">Service Health Checks</h2>
            </div>

            {checkEntries.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {checkEntries.map(([name, check]) => (
                  <div key={name} className="flex items-center justify-between px-5 py-3 hover:bg-arc-bg-3/40 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${check.ok ? 'bg-arc-success shadow-[0_0_6px_var(--arc-success)]' : 'bg-arc-danger shadow-[0_0_6px_var(--arc-danger)]'}`} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-arc-text-1 capitalize">{name.replace(/_/g, ' ')}</p>
                        {check.provider && <p className="text-xs text-arc-text-3">{check.provider}</p>}
                        {check.error && <p className="text-xs text-arc-danger mt-0.5">{check.error}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 ml-4">
                      {check.latency_ms != null && (
                        <span className="text-xs font-mono tabular-nums text-arc-text-3">{check.latency_ms}ms</span>
                      )}
                      <span className={`text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${
                        check.ok ? 'text-arc-success bg-arc-success-dim border-arc-success/25' : 'text-arc-danger bg-arc-danger-dim border-arc-danger/25'
                      }`}>
                        {check.ok ? 'OK' : 'Fail'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-5 py-16 text-center">
                <p className="text-sm text-arc-text-3">No health checks available. The API may not expose detailed checks.</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
