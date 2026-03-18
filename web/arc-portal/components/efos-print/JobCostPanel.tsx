'use client';

/**
 * Per-Job Cost Panel — Client Component (BigInt-safe)
 *
 * Displays the cost breakdown for a single anchor job:
 * total / mined / wasted cost, per-attempt cost table with mined status.
 */

import React, { useState, useEffect, useCallback } from 'react';

// ── Types ────────────────────────────────────────────────────────

interface AttemptCost {
  id: string;
  tx_hash: string;
  nonce: number;
  gas_limit: number;
  max_fee_per_gas_wei: string;
  max_priority_fee_per_gas_wei: string;
  mined_status: number | null;
  mined_block_number: number | null;
  mined_at: string | null;
  cost_wei: string | null;
  created_at: string;
}

interface JobCostData {
  anchor_job_id: string;
  chain_key: string;
  status: string;
  attempt_count: number;
  mined_attempt_count: number;
  // Exact wei strings
  total_cost_wei: string;
  mined_cost_wei: string;
  failed_cost_wei: string;
  wasted_cost_wei: string;
  // Display gwei
  total_cost_gwei: string;
  mined_cost_gwei: string;
  failed_cost_gwei: string;
  wasted_cost_gwei: string;
  attempts: AttemptCost[];
}

// ── API Base ─────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

// ── Helpers ──────────────────────────────────────────────────────

function fmtGwei(weiStr: string | null): string {
  if (!weiStr || weiStr === '0') return '—';
  try {
    const gwei = BigInt(weiStr) / 1_000_000_000n;
    const n = Number(gwei);
    if (n < 1_000) return `${n} gwei`;
    if (n < 1_000_000) return `${(n / 1_000).toFixed(1)}K gwei`;
    return `${(n / 1_000_000).toFixed(2)}M gwei`;
  } catch {
    return weiStr;
  }
}

function fmtGweiFromGwei(gweiStr: string | null): string {
  if (!gweiStr || gweiStr === '0') return '—';
  const n = Number(gweiStr);
  if (isNaN(n) || n === 0) return '—';
  if (n < 1_000) return `${n} gwei`;
  if (n < 1_000_000) return `${(n / 1_000).toFixed(1)}K gwei`;
  return `${(n / 1_000_000).toFixed(2)}M gwei`;
}

function fmtTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

// ── Main Component ───────────────────────────────────────────────

export default function JobCostPanel({ anchorJobId }: { anchorJobId: string }) {
  const [data, setData] = useState<JobCostData | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchCost = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/efos/anchor-jobs/${anchorJobId}/cost`);
      const body = await res.json();
      if (body.ok && body.data) setData(body.data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [anchorJobId]);

  useEffect(() => {
    fetchCost();
  }, [fetchCost]);

  if (loading) {
    return (
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Anchor Cost</h3>
        <p className="text-xs text-arc-text-3">Loading…</p>
      </div>
    );
  }

  if (!data || data.attempt_count === 0) return null;

  const hasWasted = data.wasted_cost_wei !== '0';

  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
      {/* Header with total cost */}
      <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-arc-text-1">
          Anchor Cost
          {data.total_cost_wei !== '0' && (
            <span className="ml-3 text-arc-gold-1 font-mono">
              {fmtGwei(data.total_cost_wei)}
            </span>
          )}
        </h3>
        <span className="text-xs text-arc-text-3">
          {data.mined_attempt_count}/{data.attempt_count} attempts mined
        </span>
      </div>

      {/* Cost breakdown: mined / wasted / failed */}
      {(data.total_cost_wei !== '0') && (
        <div className="px-5 py-3 border-b border-arc-border-1 flex flex-wrap gap-x-6 gap-y-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-500" />
            <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Effective</span>
            <span className="text-xs font-mono text-green-400">{fmtGweiFromGwei(data.mined_cost_gwei)}</span>
          </div>
          {hasWasted && (
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-yellow-500" />
              <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Wasted</span>
              <span className="text-xs font-mono text-yellow-400">{fmtGweiFromGwei(data.wasted_cost_gwei)}</span>
            </div>
          )}
          {data.failed_cost_wei !== '0' && (
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">Failed</span>
              <span className="text-xs font-mono text-red-400">{fmtGweiFromGwei(data.failed_cost_gwei)}</span>
            </div>
          )}
        </div>
      )}

      {/* Attempt table */}
      {data.attempts.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-arc-border-1 bg-arc-bg-1/50">
                <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Tx Hash</th>
                <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Nonce</th>
                <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Status</th>
                <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Block</th>
                <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Cost</th>
                <th className="px-4 py-2 font-medium text-arc-text-3 uppercase tracking-wider">Mined At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {data.attempts.map((a) => (
                <tr key={a.id} className="hover:bg-arc-bg-3/50 transition-colors">
                  <td className="px-4 py-2 font-mono text-arc-text-2">
                    {a.tx_hash.slice(0, 14)}…
                  </td>
                  <td className="px-4 py-2 font-mono text-arc-text-2">{a.nonce}</td>
                  <td className="px-4 py-2">
                    {a.mined_status === 1 ? (
                      <span className="inline-flex items-center gap-1 text-green-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-400" />✓
                      </span>
                    ) : a.mined_status === 0 ? (
                      <span className="inline-flex items-center gap-1 text-red-400">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-400" />✗
                      </span>
                    ) : (
                      <span className="text-arc-text-3">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2 font-mono text-arc-text-2">
                    {a.mined_block_number ?? '—'}
                  </td>
                  <td className="px-4 py-2 font-mono text-arc-text-1">
                    {fmtGwei(a.cost_wei)}
                  </td>
                  <td className="px-4 py-2 text-arc-text-2">
                    {fmtTime(a.mined_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
