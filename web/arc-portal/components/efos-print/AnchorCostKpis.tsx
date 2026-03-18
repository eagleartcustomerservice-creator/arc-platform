'use client';

/**
 * Anchor Cost KPIs Dashboard — Client Component (BigInt-safe)
 *
 * Displays global anchoring cost analytics:
 *   - Total spend, avg cost/anchor, p50, p95 (all BigInt-safe via _gwei fields)
 *   - Status counts
 *   - Daily spend + avg_cost dual-bar chart (CSS, no deps)
 */

import React, { useState, useEffect, useCallback } from 'react';

// ── Types ────────────────────────────────────────────────────────

interface CostSummary {
  chain_key: string | null;
  window_days: number;
  total_spend_wei: string;
  total_spend_gwei: string;
  avg_cost_per_confirmed_wei: string;
  avg_cost_per_confirmed_gwei: string;
  p50_cost_per_confirmed_wei: string;
  p50_cost_per_confirmed_gwei: string;
  p95_cost_per_confirmed_wei: string;
  p95_cost_per_confirmed_gwei: string;
  confirmed_jobs: number;
  status_counts: Record<string, number>;
}

interface DaySeries {
  day: string;
  spend_wei: string;
  spend_gwei: string;
  confirmed_jobs: number;
  attempt_count: number;
  avg_cost_wei: string;
  avg_cost_gwei: string;
}

interface FxMeta {
  source: string;
  price_usd_e8: string;
  eth_usd: string;
  observed_at: string;
  fetched_at: string;
}

interface UsdKpis {
  chain_key: string | null;
  window_days: number;
  spend: { e8: string; usd: string; cents: string };
  avg_cost_per_confirmed: { e8: string; usd: string; cents: string };
  p50_cost_per_confirmed: { e8: string; usd: string; cents: string };
  p95_cost_per_confirmed: { e8: string; usd: string; cents: string };
  confirmed_jobs: number;
  status_counts: Record<string, number>;
  fx: FxMeta;
}

interface UsdDaySeries {
  day: string;
  spend_usd_e8: string;
  spend_usd: string;
  spend_usd_cents: string;
  avg_cost_usd_e8: string;
  avg_cost_usd: string;
  avg_cost_usd_cents: string;
  confirmed_jobs: number;
  attempt_count: number;
}

// ── Stat Card ────────────────────────────────────────────────────

function StatCard({ label, value, sub, accent }: {
  label: string; value: string; sub?: string; accent?: boolean;
}) {
  return (
    <div className={`border rounded-xl p-4 ${
      accent
        ? 'bg-arc-gold-1/5 border-arc-gold-1/20'
        : 'bg-arc-bg-1 border-arc-border-1'
    }`}>
      <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">{label}</div>
      <div className={`text-2xl font-bold font-mono ${accent ? 'text-arc-gold-1' : 'text-arc-text-1'}`}>{value}</div>
      {sub && <div className="text-[10px] text-arc-text-3 mt-1">{sub}</div>}
    </div>
  );
}

// ── API Base ─────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

// ── Helpers ──────────────────────────────────────────────────────

function fmtGwei(gwei: string | number): string {
  const n = typeof gwei === 'string' ? Number(gwei) : gwei;
  if (n === 0 || isNaN(n)) return '0';
  if (n < 1_000) return `${n} gwei`;
  if (n < 1_000_000) return `${(n / 1_000).toFixed(1)}K gwei`;
  if (n < 1_000_000_000) return `${(n / 1_000_000).toFixed(2)}M gwei`;
  return `${(n / 1_000_000_000).toFixed(3)}G gwei`;
}

/** Format a USD decimal string like "1234.56789012" → "$1,234.57" */
function fmtUsd(usdStr: string): string {
  const n = parseFloat(usdStr);
  if (isNaN(n)) return '$0.00';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}

/** Format a cents BigInt string like "123456" → "$1,234.56" */
function fmtCents(centsStr: string): string {
  const n = Number(centsStr);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n / 100);
}

/** "2m ago", "1h ago", etc. from ISO string */
function fmtAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const s  = Math.floor(ms / 1_000);
  if (s < 60)     return `${s}s ago`;
  if (s < 3_600)  return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3_600)}h ago`;
  return `${Math.floor(s / 86_400)}d ago`;
}

// ── Main Component ───────────────────────────────────────────────

export default function AnchorCostKpis() {
  const [summary, setSummary] = useState<CostSummary | null>(null);
  const [series, setSeries] = useState<DaySeries[]>([]);
  const [usdKpis, setUsdKpis] = useState<UsdKpis | null>(null);
  const [usdSeries, setUsdSeries] = useState<UsdDaySeries[]>([]);
  const [fxMeta, setFxMeta] = useState<FxMeta | null>(null);
  const [unit, setUnit] = useState<'gwei' | 'usd'>('gwei');
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ days: String(days) });

      const [summaryRes, seriesRes, usdKpisRes, usdSeriesRes] = await Promise.all([
        fetch(`${API_BASE}/v1/efos/anchors/cost/summary?${params}`),
        fetch(`${API_BASE}/v1/efos/anchors/cost/by-day?${params}`),
        fetch(`${API_BASE}/v1/efos/anchors/kpis-usd?${params}`).catch(() => null),
        fetch(`${API_BASE}/v1/efos/anchors/cost-usd/by-day?${params}`).catch(() => null),
      ]);

      const summaryBody = await summaryRes.json();
      const seriesBody = await seriesRes.json();

      if (summaryBody.ok && summaryBody.data) setSummary(summaryBody.data);
      if (seriesBody.ok && seriesBody.data) setSeries(seriesBody.data.series ?? []);

      // USD data is optional — gracefully absent when no FX rate stored yet
      if (usdKpisRes?.ok) {
        const usdKpisBody = await usdKpisRes.json();
        if (usdKpisBody.ok && usdKpisBody.data) {
          setUsdKpis(usdKpisBody.data);
          setFxMeta(usdKpisBody.data.fx ?? null);
        } else {
          setUsdKpis(null);
          setFxMeta(null);
        }
      }
      if (usdSeriesRes?.ok) {
        const usdSeriesBody = await usdSeriesRes.json();
        if (usdSeriesBody.ok && usdSeriesBody.data) {
          setUsdSeries(usdSeriesBody.data.series ?? []);
        } else {
          setUsdSeries([]);
        }
      }
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  if (loading && !summary) {
    return (
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-8 text-center text-arc-text-3 text-sm">
        Loading cost analytics…
      </div>
    );
  }

  if (error && !summary) {
    return (
      <div className="rounded-xl border border-red-700/50 bg-red-950/20 p-4 text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (!summary) return null;

  // Chart data — choose series based on unit
  const isUsd = unit === 'usd';
  const activeSeries = isUsd ? usdSeries : series;

  const maxSpend = isUsd
    ? Math.max(...usdSeries.map((s) => Number(s.spend_usd_cents)), 1)
    : Math.max(...series.map((s) => Number(s.spend_gwei)), 1);
  const maxAvg = isUsd
    ? Math.max(...usdSeries.map((s) => Number(s.avg_cost_usd_cents)), 1)
    : Math.max(...series.map((s) => Number(s.avg_cost_gwei)), 1);

  const statusCounts = isUsd
    ? (usdKpis?.status_counts ?? summary.status_counts)
    : summary.status_counts;

  return (
    <div className="space-y-6">
      {/* Controls row: Window + Unit toggle */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">Window</span>
        {[7, 30, 90].map((d) => (
          <button
            key={d}
            onClick={() => setDays(d)}
            className={`px-3 py-1 text-xs rounded-full border transition-all ${
              days === d
                ? 'ring-2 ring-arc-gold-1 border-arc-gold-1 text-arc-text-1'
                : 'border-arc-border-1 text-arc-text-2 hover:border-arc-text-3'
            }`}
          >
            {d}d
          </button>
        ))}
        {loading && (
          <span className="text-[10px] text-arc-text-3 animate-pulse ml-2">updating…</span>
        )}

        {/* Unit toggle — right-aligned */}
        <div className="ml-auto flex items-center gap-1 bg-arc-bg-1 border border-arc-border-1 rounded-full p-0.5">
          <button
            onClick={() => setUnit('gwei')}
            className={`px-3 py-1 text-xs rounded-full transition-all ${
              !isUsd
                ? 'bg-arc-gold-1/20 border border-arc-gold-1/50 text-arc-text-1'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            ⬡ Gwei
          </button>
          <button
            onClick={() => setUnit('usd')}
            disabled={!usdKpis}
            title={!usdKpis ? 'No FX rate available yet — waiting for ingest worker' : undefined}
            className={`px-3 py-1 text-xs rounded-full transition-all ${
              isUsd
                ? 'bg-green-900/30 border border-green-700/50 text-green-300'
                : !usdKpis
                  ? 'text-arc-text-3/40 cursor-not-allowed'
                  : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            $ USD
          </button>
        </div>
      </div>

      {/* FX freshness bar — only when showing USD */}
      {isUsd && fxMeta && (
        <div className="flex items-center gap-3 rounded-lg border border-green-800/30 bg-green-950/20 px-4 py-2 text-[11px] text-green-300">
          <span className="font-mono font-semibold">${fmtUsd(fxMeta.eth_usd)} ETH/USD</span>
          <span className="text-green-300/50">·</span>
          <span className="text-arc-text-3">source: {fxMeta.source}</span>
          <span className="text-green-300/50">·</span>
          <span className="text-arc-text-3">observed {fmtAgo(fxMeta.observed_at)}</span>
          <span className="text-green-300/50">·</span>
          <span className="text-arc-text-3">ingested {fmtAgo(fxMeta.fetched_at)}</span>
        </div>
      )}

      {/* KPI cards — 5 across on md+ */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {isUsd && usdKpis ? (
          <>
            <StatCard
              label="Total Spend"
              value={fmtCents(usdKpis.spend.cents)}
              sub={`${days}-day window`}
              accent
            />
            <StatCard
              label="Avg Cost / Anchor"
              value={fmtCents(usdKpis.avg_cost_per_confirmed.cents)}
              sub={`${usdKpis.confirmed_jobs} confirmed`}
            />
            <StatCard
              label="P50 Cost"
              value={fmtCents(usdKpis.p50_cost_per_confirmed.cents)}
              sub="median per anchor"
            />
            <StatCard
              label="P95 Cost"
              value={fmtCents(usdKpis.p95_cost_per_confirmed.cents)}
              sub="95th percentile"
            />
            <StatCard
              label="Confirmed"
              value={String(usdKpis.confirmed_jobs)}
              sub={`of ${Object.values(usdKpis.status_counts).reduce((a, b) => a + b, 0)} total`}
            />
          </>
        ) : (
          <>
            <StatCard
              label="Total Spend"
              value={fmtGwei(summary.total_spend_gwei)}
              sub={`${days}-day window`}
              accent
            />
            <StatCard
              label="Avg Cost / Anchor"
              value={fmtGwei(summary.avg_cost_per_confirmed_gwei)}
              sub={`${summary.confirmed_jobs} confirmed`}
            />
            <StatCard
              label="P50 Cost"
              value={fmtGwei(summary.p50_cost_per_confirmed_gwei)}
              sub="median per anchor"
            />
            <StatCard
              label="P95 Cost"
              value={fmtGwei(summary.p95_cost_per_confirmed_gwei)}
              sub="95th percentile"
            />
            <StatCard
              label="Confirmed"
              value={String(summary.confirmed_jobs)}
              sub={`of ${Object.values(summary.status_counts).reduce((a, b) => a + b, 0)} total`}
            />
          </>
        )}
      </div>

      {/* Status breakdown (mini pills) */}
      {Object.keys(statusCounts).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {Object.entries(statusCounts).map(([status, count]) => (
            <span
              key={status}
              className={`text-[10px] font-medium px-2.5 py-1 rounded-full border ${
                status === 'confirmed'
                  ? 'border-green-700/40 bg-green-900/20 text-green-300'
                  : status === 'failed'
                    ? 'border-red-700/40 bg-red-900/20 text-red-300'
                    : status === 'submitted'
                      ? 'border-yellow-700/40 bg-yellow-900/20 text-yellow-300'
                      : 'border-arc-border-1 bg-arc-bg-1 text-arc-text-3'
              }`}
            >
              {status}: {count}
            </span>
          ))}
        </div>
      )}

      {/* Daily spend + avg cost dual-bar chart */}
      {activeSeries.length > 0 && (
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-arc-text-1">
              Daily Anchor Spend{isUsd ? ' (USD)' : ''}
            </h3>
            <div className="flex items-center gap-4 text-[10px] text-arc-text-3">
              <span className="flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-arc-gold-1/70" />
                Spend
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block w-2.5 h-2.5 rounded-sm bg-blue-500/50" />
                Avg Cost
              </span>
            </div>
          </div>

          <div className="flex items-end gap-[2px] h-44">
            {isUsd
              ? usdSeries.map((d) => {
                  const spendPct = Math.max((Number(d.spend_usd_cents) / maxSpend) * 100, 2);
                  const avgPct   = maxAvg > 0 ? Math.max((Number(d.avg_cost_usd_cents) / maxAvg) * 100, 0) : 0;
                  return (
                    <div key={d.day} className="flex-1 group relative flex items-end gap-[1px]">
                      <div className="flex-1 bg-arc-gold-1/70 hover:bg-arc-gold-1 rounded-t transition-all" style={{ height: `${spendPct}%` }} />
                      <div className="flex-1 bg-blue-500/40 hover:bg-blue-500/70 rounded-t transition-all" style={{ height: `${avgPct}%` }} />
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block bg-arc-bg-1 border border-arc-border-1 rounded-lg px-2.5 py-1.5 text-[10px] text-arc-text-1 whitespace-nowrap z-10 shadow-lg">
                        <div className="font-semibold mb-0.5">{d.day}</div>
                        <div className="text-arc-gold-1">Spend: {fmtCents(d.spend_usd_cents)}</div>
                        <div className="text-blue-400">Avg: {fmtCents(d.avg_cost_usd_cents)}</div>
                        <div className="text-arc-text-3">{d.confirmed_jobs} confirmed · {d.attempt_count} attempts</div>
                      </div>
                    </div>
                  );
                })
              : series.map((d) => {
                  const spendPct = Math.max((Number(d.spend_gwei) / maxSpend) * 100, 2);
                  const avgPct   = maxAvg > 0 ? Math.max((Number(d.avg_cost_gwei) / maxAvg) * 100, 0) : 0;
                  return (
                    <div key={d.day} className="flex-1 group relative flex items-end gap-[1px]">
                      <div className="flex-1 bg-arc-gold-1/70 hover:bg-arc-gold-1 rounded-t transition-all" style={{ height: `${spendPct}%` }} />
                      <div className="flex-1 bg-blue-500/40 hover:bg-blue-500/70 rounded-t transition-all" style={{ height: `${avgPct}%` }} />
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block bg-arc-bg-1 border border-arc-border-1 rounded-lg px-2.5 py-1.5 text-[10px] text-arc-text-1 whitespace-nowrap z-10 shadow-lg">
                        <div className="font-semibold mb-0.5">{d.day}</div>
                        <div className="text-arc-gold-1">Spend: {fmtGwei(d.spend_gwei)}</div>
                        <div className="text-blue-400">Avg: {fmtGwei(d.avg_cost_gwei)}</div>
                        <div className="text-arc-text-3">{d.confirmed_jobs} confirmed · {d.attempt_count} attempts</div>
                      </div>
                    </div>
                  );
                })
            }
          </div>
          <div className="flex justify-between mt-2 text-[10px] text-arc-text-3">
            <span>{activeSeries[0]?.day ?? ''}</span>
            <span>{activeSeries[activeSeries.length - 1]?.day ?? ''}</span>
          </div>
        </div>
      )}
    </div>
  );
}
