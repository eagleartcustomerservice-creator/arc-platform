'use client';

import { useEffect, useState, useCallback } from 'react';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';
import { StatusBadge } from '@arc/shared/components/StatusBadge';

/**
 * ARC Platform Monitoring Dashboard
 *
 * Aggregates data from existing observability APIs:
 * - /ops/dashboard/overview — Platform overview
 * - /ops/errors/recent — Recent errors
 * - /ops/payouts/health — Payout system health
 * - /ops/performance/summary — Performance metrics
 */

const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

async function fetchJson<T = Record<string, unknown>>(path: string): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE}/v1${path}`, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

interface KpiItem {
  label: string;
  value: string | number;
  color: string;
  change?: string;
}

interface OpsOverview {
  total_masters?: number;
  masters_count?: number;
  total_tokens?: number;
  tokens_count?: number;
  data?: OpsOverview;
  [key: string]: unknown;
}

interface OpsError {
  error_id?: string;
  message?: string;
  error_message?: string;
  severity?: string;
  status?: string;
  route?: string;
  status_code?: number;
  created_at?: string;
}

interface OpsPayoutHealth {
  status?: string;
  ok?: boolean;
  pending?: number;
  pending_count?: number;
  processing?: number;
  processing_count?: number;
  completed?: number;
  completed_count?: number;
  failed?: number;
  failed_count?: number;
  failure_rate?: number;
  data?: OpsPayoutHealth;
  [key: string]: unknown;
}

interface OpsPerformance {
  total_requests?: number;
  request_count?: number;
  avg_response_ms?: number;
  p50_ms?: number;
  p95_ms?: number;
  p99_ms?: number;
  success_rate?: number;
  error_rate?: number;
  avg_db_ms?: number;
  cache_hit_rate?: number;
  data?: OpsPerformance;
  [key: string]: unknown;
}

export default function MonitoringDashboard() {
  const [overview, setOverview] = useState<OpsOverview | null>(null);
  const [errors, setErrors] = useState<OpsError[]>([]);
  const [payoutHealth, setPayoutHealth] = useState<OpsPayoutHealth | null>(null);
  const [performance, setPerformance] = useState<OpsPerformance | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setFetchError(null);
    try {
      const [ovRes, errRes, payRes, perfRes] = await Promise.allSettled([
        fetchJson<OpsOverview>('/ops/dashboard/overview'),
        fetchJson<{ data?: { errors?: OpsError[] }; errors?: OpsError[] }>('/ops/errors/recent'),
        fetchJson<OpsPayoutHealth>('/ops/payouts/health'),
        fetchJson<OpsPerformance>('/ops/performance/summary'),
      ]);
      setOverview(ovRes.status === 'fulfilled' ? (ovRes.value?.data ?? ovRes.value) : null);
      setErrors(errRes.status === 'fulfilled' ? (errRes.value?.data?.errors ?? errRes.value?.errors ?? []) : []);
      setPayoutHealth(payRes.status === 'fulfilled' ? (payRes.value?.data ?? payRes.value) : null);
      setPerformance(perfRes.status === 'fulfilled' ? (perfRes.value?.data ?? perfRes.value) : null);
      setLastRefresh(new Date());
    } catch (err: unknown) {
      setFetchError(err instanceof Error ? err.message : 'Failed to load monitoring data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // Auto-refresh every 30 seconds
  useEffect(() => {
    const interval = setInterval(refresh, 30_000);
    return () => clearInterval(interval);
  }, [refresh]);

  /* ── KPI cards ────────────────────────────────────────────── */
  const kpis: KpiItem[] = [
    {
      label: 'Total Assets',
      value: overview?.total_masters ?? overview?.masters_count ?? '—',
      color: 'text-arc-gold-1',
    },
    {
      label: 'Active Tokens',
      value: overview?.total_tokens ?? overview?.tokens_count ?? '—',
      color: 'text-arc-text-1',
    },
    {
      label: 'Payout Status',
      value: payoutHealth?.status === 'healthy' || payoutHealth?.ok ? 'Healthy' : payoutHealth?.status || '—',
      color: payoutHealth?.status === 'healthy' || payoutHealth?.ok ? 'text-arc-success' : 'text-arc-warning',
    },
    {
      label: 'Avg Response',
      value: performance?.avg_response_ms != null ? `${Math.round(performance.avg_response_ms)}ms` : (performance?.p50_ms != null ? `${performance.p50_ms}ms` : '—'),
      color: 'text-arc-text-1',
    },
  ];

  return (
    <div className="space-y-6">
      {/* ── Header ───────────────────────────────────────────── */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">
            Platform Monitoring
          </h1>
          <p className="mt-1 text-sm text-arc-text-3">
            Real-time health, errors, payouts & performance
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-arc-text-3">
            Updated {lastRefresh.toLocaleTimeString()}
          </span>
          <button
            onClick={refresh}
            className="px-4 py-2 text-sm font-medium bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-2 hover:text-arc-text-1 hover:border-arc-border-2 transition-all"
          >
            Refresh
          </button>
        </div>
      </header>

      {/* ── Loading ──────────────────────────────────────────── */}
      {isLoading && (
        <div className="flex items-center justify-center h-48">
          <LoadingSpinner size="lg" />
        </div>
      )}

      {/* ── Error banner ─────────────────────────────────────── */}
      {fetchError && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {fetchError}
        </div>
      )}

      {/* ── Dashboard ────────────────────────────────────────── */}
      {!isLoading && (
        <>
          {/* KPI row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4"
              >
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">
                  {kpi.label}
                </p>
                <p className={`text-xl font-display font-bold ${kpi.color}`}>
                  {kpi.value}
                </p>
                {kpi.change && (
                  <p className="text-xs text-arc-text-3 mt-0.5">{kpi.change}</p>
                )}
              </div>
            ))}
          </div>

          {/* Two-column layout: Errors + Payout Health */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* ── Recent Errors ──────────────────────────────── */}
            <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-arc-text-1 font-display">
                  Recent Errors
                </h2>
                <span className="text-xs text-arc-text-3">
                  {errors.length} error{errors.length !== 1 ? 's' : ''}
                </span>
              </div>
              {errors.length > 0 ? (
                <div className="divide-y divide-arc-border-1 max-h-80 overflow-y-auto">
                  {errors.slice(0, 10).map((err, i) => (
                    <div
                      key={err.error_id || i}
                      className="px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm text-arc-text-1 font-medium truncate">
                          {err.message || err.error_message || 'Unknown error'}
                        </p>
                        <StatusBadge
                          status={err.severity || err.status || 'failed'}
                          size="sm"
                        />
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-xs text-arc-text-3">
                        {err.route && <span>{err.route}</span>}
                        {err.status_code && <span>HTTP {err.status_code}</span>}
                        {err.created_at && (
                          <span>{new Date(err.created_at).toLocaleString()}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-12 text-center">
                  <p className="text-sm text-arc-success">No recent errors</p>
                </div>
              )}
            </section>

            {/* ── Payout Health ──────────────────────────────── */}
            <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1">
                <h2 className="text-sm font-semibold text-arc-text-1 font-display">
                  Payout Health
                </h2>
              </div>
              {payoutHealth ? (
                <div className="p-5 space-y-4">
                  {[
                    { label: 'Pending', value: payoutHealth.pending ?? payoutHealth.pending_count ?? 0 },
                    { label: 'Processing', value: payoutHealth.processing ?? payoutHealth.processing_count ?? 0 },
                    { label: 'Completed (24h)', value: payoutHealth.completed ?? payoutHealth.completed_count ?? 0 },
                    { label: 'Failed', value: payoutHealth.failed ?? payoutHealth.failed_count ?? 0 },
                    { label: 'Failure Rate', value: payoutHealth.failure_rate != null ? `${(payoutHealth.failure_rate * 100).toFixed(1)}%` : '—' },
                  ].map((row) => (
                    <div key={row.label} className="flex items-center justify-between">
                      <span className="text-sm text-arc-text-2">{row.label}</span>
                      <span className="text-sm font-medium text-arc-text-1 font-mono tabular-nums">
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-12 text-center">
                  <p className="text-sm text-arc-text-3">Payout data unavailable</p>
                </div>
              )}
            </section>
          </div>

          {/* ── Performance Summary ──────────────────────────── */}
          <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
            <div className="px-5 py-4 border-b border-arc-border-1">
              <h2 className="text-sm font-semibold text-arc-text-1 font-display">
                Performance Summary
              </h2>
            </div>
            {performance ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-arc-border-1">
                {[
                  { label: 'Total Requests', value: performance.total_requests ?? performance.request_count ?? '—' },
                  { label: 'P50 Latency', value: performance.p50_ms != null ? `${performance.p50_ms}ms` : '—' },
                  { label: 'P95 Latency', value: performance.p95_ms != null ? `${performance.p95_ms}ms` : '—' },
                  { label: 'P99 Latency', value: performance.p99_ms != null ? `${performance.p99_ms}ms` : '—' },
                  { label: 'Success Rate', value: performance.success_rate != null ? `${(performance.success_rate * 100).toFixed(1)}%` : '—' },
                  { label: 'Error Rate', value: performance.error_rate != null ? `${(performance.error_rate * 100).toFixed(2)}%` : '—' },
                  { label: 'Avg DB Query', value: performance.avg_db_ms != null ? `${performance.avg_db_ms}ms` : '—' },
                  { label: 'Cache Hit Rate', value: performance.cache_hit_rate != null ? `${(performance.cache_hit_rate * 100).toFixed(1)}%` : '—' },
                ].map((metric) => (
                  <div key={metric.label} className="bg-arc-bg-2 p-4">
                    <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider mb-1">
                      {metric.label}
                    </p>
                    <p className="text-lg font-display font-bold text-arc-text-1 font-mono tabular-nums">
                      {metric.value}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-arc-text-3">Performance data unavailable</p>
              </div>
            )}
          </section>

          {/* ── Platform Overview ─────────────────────────────── */}
          {overview && (
            <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1">
                <h2 className="text-sm font-semibold text-arc-text-1 font-display">
                  Platform Overview
                </h2>
              </div>
              <div className="p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {Object.entries(overview).slice(0, 10).map(([key, value]) => (
                  <div key={key}>
                    <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider mb-0.5">
                      {key.replace(/_/g, ' ')}
                    </p>
                    <p className="text-sm font-medium text-arc-text-1">
                      {typeof value === 'number' ? value.toLocaleString() : String(value ?? '—')}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
