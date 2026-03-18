'use client';

/**
 * FX Health Dashboard — Client Component
 *
 * Displays dual-source FX health:
 *   - Confidence grade badge (A/B/C/D)
 *   - Status badge (ok/divergent/stale/partial/down)
 *   - Spread (bps)
 *   - Primary / Secondary prices
 *   - Snapshot history table
 *   - "Ingest Now" button for on-demand fetch
 */

import React, { useState, useEffect, useCallback } from 'react';

// ── Types ────────────────────────────────────────────────────────

interface PriceField {
  e8: string;
  usd: string;
}

interface FxHealthSnapshot {
  id: string;
  pair?: string;
  primary_source: string;
  secondary_source: string;
  primary_price: PriceField | null;
  secondary_price: PriceField | null;
  spread_bps: number | null;
  confidence: string;
  status: string;
  notes?: Record<string, unknown>;
  evaluated_at: string;
}

// ── API Base ─────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

// ── Badge Helpers ────────────────────────────────────────────────

function ConfidenceBadge({ grade }: { grade: string }) {
  const colors: Record<string, string> = {
    A: 'bg-green-900/30 text-green-300 border-green-700/40',
    B: 'bg-blue-900/30 text-blue-300 border-blue-700/40',
    C: 'bg-yellow-900/30 text-yellow-300 border-yellow-700/40',
    D: 'bg-red-900/30 text-red-300 border-red-700/40',
  };
  return (
    <span className={`text-lg font-bold font-mono px-3 py-1 rounded-lg border ${colors[grade] ?? colors.D}`}>
      {grade}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    ok: 'bg-green-900/20 text-green-400 border-green-700/40',
    divergent: 'bg-red-900/20 text-red-400 border-red-700/40',
    stale: 'bg-yellow-900/20 text-yellow-400 border-yellow-700/40',
    partial: 'bg-orange-900/20 text-orange-400 border-orange-700/40',
    down: 'bg-red-900/30 text-red-300 border-red-600/50',
  };
  return (
    <span className={`text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full border ${colors[status] ?? colors.down}`}>
      {status}
    </span>
  );
}

// ── Time helper ──────────────────────────────────────────────────

function fmtAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const s = Math.floor(ms / 1_000);
  if (s < 60) return `${s}s ago`;
  if (s < 3_600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3_600)}h ago`;
  return `${Math.floor(s / 86_400)}d ago`;
}

function fmtUsd(usd: string | undefined): string {
  if (!usd) return '—';
  const n = parseFloat(usd);
  if (isNaN(n)) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
}

// ── Main Component ───────────────────────────────────────────────

export default function FxHealthPanel() {
  const [latest, setLatest] = useState<FxHealthSnapshot | null>(null);
  const [history, setHistory] = useState<FxHealthSnapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [ingesting, setIngesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [latestRes, historyRes] = await Promise.all([
        fetch(`${API_BASE}/v1/efos/fx/health/latest`),
        fetch(`${API_BASE}/v1/efos/fx/health?limit=20`),
      ]);

      const latestBody = await latestRes.json();
      const historyBody = await historyRes.json();

      if (latestBody.ok && latestBody.data) setLatest(latestBody.data);
      if (historyBody.ok && historyBody.data) setHistory(historyBody.data.snapshots ?? []);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30_000); // auto-refresh 30s
    return () => clearInterval(interval);
  }, [fetchData]);

  const handleIngestNow = async () => {
    setIngesting(true);
    try {
      // Trigger both providers
      await Promise.all([
        fetch(`${API_BASE}/v1/efos/fx-rates/ingest`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'coinbase' }),
        }),
        fetch(`${API_BASE}/v1/efos/fx-rates/ingest`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'coingecko' }),
        }),
      ]);
      // Refresh after a brief delay
      setTimeout(fetchData, 2000);
    } catch {
      // silent
    } finally {
      setIngesting(false);
    }
  };

  if (loading && !latest) {
    return (
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-8 text-center text-arc-text-3 text-sm">
        Loading FX health…
      </div>
    );
  }

  if (error && !latest) {
    return (
      <div className="rounded-xl border border-red-700/50 bg-red-950/20 p-4 text-sm text-red-300">
        {error}
      </div>
    );
  }

  if (!latest) {
    return (
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-6 text-center text-arc-text-3 text-sm">
        No FX health snapshots yet. The dual-ingest worker will create them automatically.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Main health card */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            <ConfidenceBadge grade={latest.confidence} />
            <div>
              <div className="text-sm font-semibold text-arc-text-1">ETH / USD</div>
              <div className="flex items-center gap-2 mt-1">
                <StatusBadge status={latest.status} />
                <span className="text-[10px] text-arc-text-3">{fmtAgo(latest.evaluated_at)}</span>
              </div>
            </div>
          </div>
          <button
            onClick={handleIngestNow}
            disabled={ingesting}
            className="px-3 py-1.5 text-xs rounded-lg border border-arc-border-1 text-arc-text-2 hover:border-arc-gold-1 hover:text-arc-text-1 transition-all disabled:opacity-50"
          >
            {ingesting ? 'Ingesting…' : 'Ingest Now'}
          </button>
        </div>

        {/* Price cards */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-arc-bg-1 border border-arc-border-1 rounded-xl p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">
              {latest.primary_source}
              <span className="ml-1.5 text-[8px] text-arc-gold-1/60 font-normal">PRIMARY</span>
            </div>
            <div className="text-xl font-bold font-mono text-arc-text-1">
              {fmtUsd(latest.primary_price?.usd)}
            </div>
          </div>

          <div className="bg-arc-bg-1 border border-arc-border-1 rounded-xl p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">
              {latest.secondary_source}
              <span className="ml-1.5 text-[8px] text-blue-400/60 font-normal">SECONDARY</span>
            </div>
            <div className="text-xl font-bold font-mono text-arc-text-1">
              {fmtUsd(latest.secondary_price?.usd)}
            </div>
          </div>

          <div className="bg-arc-bg-1 border border-arc-border-1 rounded-xl p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">Spread</div>
            <div className={`text-xl font-bold font-mono ${
              latest.spread_bps !== null && latest.spread_bps > 50
                ? 'text-red-400'
                : latest.spread_bps !== null && latest.spread_bps > 25
                  ? 'text-yellow-400'
                  : 'text-green-400'
            }`}>
              {latest.spread_bps !== null ? `${latest.spread_bps} bps` : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* Confidence guide */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Confidence Grades</h3>
        <div className="grid grid-cols-4 gap-2 text-xs">
          {[
            { grade: 'A', desc: '≤10 bps, both fresh', color: 'text-green-400' },
            { grade: 'B', desc: '≤25 bps, both fresh', color: 'text-blue-400' },
            { grade: 'C', desc: '≤75 bps or one stale', color: 'text-yellow-400' },
            { grade: 'D', desc: '>75 bps or both stale', color: 'text-red-400' },
          ].map(({ grade, desc, color }) => (
            <div key={grade} className="flex items-start gap-2">
              <span className={`font-bold font-mono ${color}`}>{grade}</span>
              <span className="text-arc-text-3">{desc}</span>
            </div>
          ))}
        </div>
      </div>

      {/* History table */}
      {history.length > 0 && (
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
          <div className="px-5 py-3 border-b border-arc-border-1">
            <h3 className="text-sm font-semibold text-arc-text-1">Snapshot History</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-arc-border-1 bg-arc-bg-1/50">
                  <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Time</th>
                  <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Grade</th>
                  <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Status</th>
                  <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Spread</th>
                  <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Primary</th>
                  <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Secondary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-arc-border-1">
                {history.map((s) => (
                  <tr key={s.id} className="hover:bg-arc-bg-3/50 transition-colors">
                    <td className="px-4 py-2 text-arc-text-2">{fmtAgo(s.evaluated_at)}</td>
                    <td className="px-4 py-2">
                      <span className={`font-bold font-mono ${
                        s.confidence === 'A' ? 'text-green-400'
                          : s.confidence === 'B' ? 'text-blue-400'
                            : s.confidence === 'C' ? 'text-yellow-400'
                              : 'text-red-400'
                      }`}>{s.confidence}</span>
                    </td>
                    <td className="px-4 py-2"><StatusBadge status={s.status} /></td>
                    <td className="px-4 py-2 font-mono text-arc-text-1">
                      {s.spread_bps !== null ? `${s.spread_bps}` : '—'}
                    </td>
                    <td className="px-4 py-2 font-mono text-arc-text-2">
                      {fmtUsd(s.primary_price?.usd)}
                    </td>
                    <td className="px-4 py-2 font-mono text-arc-text-2">
                      {fmtUsd(s.secondary_price?.usd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
