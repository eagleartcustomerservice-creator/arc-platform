'use client';

/**
 * Anchoring KPIs Dashboard — Client Component
 *
 * Fetches and displays live anchoring metrics:
 *   - Status counts (prepared / submitted / confirmed / failed)
 *   - Pending age buckets (< 15m / 15-30m / 30-60m / > 60m)
 *   - Avg confirm time, avg bumps, avg rebroadcasts
 *   - Stuck rate
 *   - Decision kind distribution
 */

import React, { useState, useEffect, useCallback } from 'react';

// ── Types ────────────────────────────────────────────────────────

interface KpiData {
  status_counts: { prepared: number; submitted: number; confirmed: number; failed: number };
  pending_age_buckets: { under_15m: number; m15_to_30: number; m30_to_60: number; over_60m: number };
  avg_confirm_sec: number;
  avg_bumps: number;
  avg_rebroadcasts: number;
  stuck_rate: number;
  decision_kind_counts: { kind: string; count: number }[];
}

// ── Stat Card ────────────────────────────────────────────────────

function StatCard({ label, value, sub, tone = 'neutral' }: {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'neutral' | 'good' | 'bad' | 'warn';
}) {
  const toneText =
    tone === 'good' ? 'text-green-400' :
    tone === 'bad' ? 'text-red-400' :
    tone === 'warn' ? 'text-yellow-400' :
    'text-arc-text-1';

  return (
    <div className="bg-arc-bg-1 border border-arc-border-1 rounded-xl p-4">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">{label}</div>
      <div className={`text-2xl font-bold font-mono ${toneText}`}>{value}</div>
      {sub && <div className="text-[10px] text-arc-text-3 mt-1">{sub}</div>}
    </div>
  );
}

// ── Kind Badge ───────────────────────────────────────────────────

function kindColor(kind: string): string {
  const map: Record<string, string> = {
    confirm: 'bg-green-800/60',
    wait: 'bg-gray-700/60',
    rebroadcast: 'bg-blue-800/60',
    replace: 'bg-purple-800/60',
    raise_incident: 'bg-orange-800/60',
    fail: 'bg-red-800/60',
  };
  return map[kind] ?? 'bg-arc-bg-3';
}

// ── API Base ─────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

// ── Main Component ───────────────────────────────────────────────

export default function AnchoringKpis() {
  const [data, setData] = useState<KpiData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchKpis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/efos/anchors/kpis`);
      const body = await res.json();
      if (body.ok && body.data) {
        setData(body.data);
      } else {
        setError(body.reason ?? 'Failed to load KPIs');
      }
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKpis();
    // Auto-refresh every 30s
    const timer = setInterval(fetchKpis, 30_000);
    return () => clearInterval(timer);
  }, [fetchKpis]);

  const fmtSec = (sec: number): string => {
    if (sec < 60) return `${Math.round(sec)}s`;
    if (sec < 3600) return `${(sec / 60).toFixed(1)}m`;
    return `${(sec / 3600).toFixed(1)}h`;
  };

  if (loading && !data) {
    return (
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-8 text-center text-arc-text-3 text-sm">
        Loading KPIs…
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="rounded-xl border border-red-700/50 bg-red-950/20 p-4 text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const totalJobs = data.status_counts.prepared + data.status_counts.submitted +
                    data.status_counts.confirmed + data.status_counts.failed;
  const totalPending = data.pending_age_buckets.under_15m + data.pending_age_buckets.m15_to_30 +
                       data.pending_age_buckets.m30_to_60 + data.pending_age_buckets.over_60m;

  return (
    <div className="space-y-6">
      {/* ── Top-level KPI cards ──────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
        <StatCard
          label="Confirmed"
          value={data.status_counts.confirmed}
          sub={totalJobs > 0 ? `${Math.round((data.status_counts.confirmed / totalJobs) * 100)}% of total` : ''}
          tone="good"
        />
        <StatCard
          label="Submitted"
          value={data.status_counts.submitted}
          tone={data.status_counts.submitted > 0 ? 'warn' : 'neutral'}
        />
        <StatCard
          label="Failed"
          value={data.status_counts.failed}
          tone={data.status_counts.failed > 0 ? 'bad' : 'neutral'}
        />
        <StatCard
          label="Avg Confirm"
          value={fmtSec(data.avg_confirm_sec)}
          sub="submitted → confirmed"
        />
        <StatCard
          label="Avg Bumps"
          value={data.avg_bumps.toFixed(1)}
          sub="per confirmed job"
        />
        <StatCard
          label="Stuck Rate"
          value={`${data.stuck_rate.toFixed(1)}%`}
          sub="submitted / active"
          tone={data.stuck_rate > 50 ? 'bad' : data.stuck_rate > 20 ? 'warn' : 'good'}
        />
      </div>

      {/* ── Pending age distribution ────────────────────────── */}
      {totalPending > 0 && (
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
          <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Pending Age Distribution</h3>
          <div className="grid grid-cols-4 gap-3">
            {([
              { label: '< 15m', value: data.pending_age_buckets.under_15m, tone: 'good' as const },
              { label: '15–30m', value: data.pending_age_buckets.m15_to_30, tone: 'warn' as const },
              { label: '30–60m', value: data.pending_age_buckets.m30_to_60, tone: 'bad' as const },
              { label: '> 60m', value: data.pending_age_buckets.over_60m, tone: 'bad' as const },
            ]).map((b) => (
              <div key={b.label} className="text-center">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">{b.label}</div>
                <div className={`text-xl font-bold font-mono ${
                  b.tone === 'good' ? 'text-green-400' :
                  b.tone === 'warn' ? 'text-yellow-400' :
                  'text-red-400'
                }`}>
                  {b.value}
                </div>
                {totalPending > 0 && (
                  <div className="mt-2 h-2 bg-arc-bg-3 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        b.tone === 'good' ? 'bg-green-500' :
                        b.tone === 'warn' ? 'bg-yellow-500' :
                        'bg-red-500'
                      }`}
                      style={{ width: `${Math.max((b.value / totalPending) * 100, 2)}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Decision kind breakdown ─────────────────────────── */}
      {data.decision_kind_counts.length > 0 && (
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
          <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Decision Distribution</h3>
          <div className="flex flex-wrap gap-3">
            {data.decision_kind_counts.map((d) => (
              <div key={d.kind} className="flex items-center gap-2">
                <div className={`w-3 h-3 rounded-full ${kindColor(d.kind)}`} />
                <span className="text-xs text-arc-text-2">{d.kind}</span>
                <span className="text-xs font-mono font-bold text-arc-text-1">{d.count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
