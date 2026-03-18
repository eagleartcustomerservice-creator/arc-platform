'use client';

/**
 * Tail Anchor Batches — Admin List Page
 *
 * Lists recent Merkle batch commitments with filter controls,
 * status badges, truncated root/tx display with copy buttons,
 * and deep links to the batch detail page.
 *
 * Route: /efos/anchors/tail
 * API:   GET /v1/efos/anchors/tail/batches/latest?chain_id=&network=&cadence=&limit=
 */

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

type BatchStatus = 'created' | 'submitted' | 'confirmed' | 'failed';

interface BatchRow {
  batch_id: string;
  cadence: string;
  window_start_at: string;
  window_end_at: string;
  leaf_count: number;
  merkle_root: string;
  payload_sha256: string;
  status: BatchStatus;
  tx_hash: string | null;
  submitted_at: string | null;
  confirmed_at: string | null;
  created_at: string;
}

export default function TailAnchorsPage() {
  const sp = useSearchParams();
  const router = useRouter();

  const chain_id = sp.get('chain_id') ?? 'polygon';
  const network = sp.get('network') ?? 'mainnet';
  const cadence = sp.get('cadence') ?? 'hourly';

  const [rows, setRows] = useState<BatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams({ chain_id, network, cadence, limit: '25' });
      const res = await fetch(`${API}/v1/efos/anchors/tail/batches/latest?${qs}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!json?.ok) throw new Error(json?.error?.message ?? 'Failed to load batches.');
      setRows(json.rows ?? []);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }, [chain_id, network, cadence]);

  useEffect(() => {
    load();
  }, [load]);

  function setParam(k: string, v: string) {
    const u = new URL(window.location.href);
    u.searchParams.set(k, v);
    router.push(u.pathname + '?' + u.searchParams.toString());
  }

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex justify-between items-center flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1">Tail Anchor Batches</h1>
          <p className="text-sm text-arc-text-3 mt-1">
            Periodic Merkle commitments of attestation event-chain tails.
          </p>
        </div>
        <button onClick={load} disabled={loading} style={btnStyle}>
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-4 flex-wrap mb-5">
        <FilterSelect
          label="Chain"
          value={chain_id}
          onChange={(v) => setParam('chain_id', v)}
          options={['polygon', 'ethereum', 'base', 'arbitrum']}
        />
        <FilterSelect
          label="Network"
          value={network}
          onChange={(v) => setParam('network', v)}
          options={['mainnet', 'testnet']}
        />
        <FilterSelect
          label="Cadence"
          value={cadence}
          onChange={(v) => setParam('cadence', v)}
          options={['hourly', 'daily', 'manual']}
        />
      </div>

      {err && (
        <div className="mb-4 p-3 rounded-xl border border-red-800 bg-red-950 text-red-300 text-sm">
          {err}
        </div>
      )}

      {/* Table */}
      <div className="border border-arc-border-2 rounded-xl overflow-hidden bg-arc-bg-1">
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-left text-xs text-arc-text-3 border-b border-arc-border-2">
              <th className="px-4 py-3">Window end</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Leaves</th>
              <th className="px-4 py-3">Merkle root</th>
              <th className="px-4 py-3">Tx</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.batch_id} className="border-t border-arc-border-2 hover:bg-arc-bg-2 transition-colors">
                <td className="px-4 py-3 align-top">
                  <div className="font-mono text-xs text-arc-text-1">{r.window_end_at}</div>
                  <div className="font-mono text-xs text-arc-text-3 mt-0.5">
                    {r.window_start_at} →
                  </div>
                </td>

                <td className="px-4 py-3 align-top">
                  <StatusBadge status={r.status} />
                </td>

                <td className="px-4 py-3 align-top">
                  <span className="font-mono text-xs text-arc-text-1">{r.leaf_count}</span>
                </td>

                <td className="px-4 py-3 align-top">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-arc-text-2" title={r.merkle_root}>
                      {r.merkle_root.slice(0, 10)}…{r.merkle_root.slice(-8)}
                    </span>
                    <CopyButton text={r.merkle_root} />
                  </div>
                </td>

                <td className="px-4 py-3 align-top">
                  {r.tx_hash ? (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-arc-text-2" title={r.tx_hash}>
                        {r.tx_hash.slice(0, 10)}…{r.tx_hash.slice(-6)}
                      </span>
                      <CopyButton text={r.tx_hash} />
                    </div>
                  ) : (
                    <span className="text-xs text-arc-text-3">—</span>
                  )}
                </td>

                <td className="px-4 py-3 align-top">
                  <Link
                    href={`/efos/anchors/tail/${encodeURIComponent(r.batch_id)}`}
                    style={linkBtnStyle}
                  >
                    Open ↗
                  </Link>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-sm text-arc-text-3 text-center">
                  No batches found for these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────────

function StatusBadge({ status }: { status: BatchStatus }) {
  const colors: Record<BatchStatus, string> = {
    confirmed: 'border-green-700 bg-green-950 text-green-300',
    submitted: 'border-blue-700 bg-blue-950 text-blue-300',
    created:   'border-arc-border-2 bg-arc-bg-2 text-arc-text-2',
    failed:    'border-red-700 bg-red-950 text-red-300',
  };
  return (
    <span
      className={`inline-block px-2.5 py-0.5 rounded-full border text-xs font-bold ${colors[status] ?? colors.created}`}
    >
      {status}
    </span>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-arc-text-3">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="px-3 py-1.5 rounded-lg border border-arc-border-2 bg-arc-bg-2 text-arc-text-1 text-xs"
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = React.useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 900);
    } catch { /* ignore */ }
  }
  return (
    <button onClick={copy} style={copyBtnStyle}>
      {copied ? '✓' : 'Copy'}
    </button>
  );
}

// ── Styles (inline — no Tailwind deps for dynamic values) ────────

const btnStyle: React.CSSProperties = {
  padding: '8px 14px',
  borderRadius: 10,
  border: '1px solid #2a2a2a',
  background: '#111',
  color: '#fff',
  cursor: 'pointer',
  fontSize: 13,
};

const linkBtnStyle: React.CSSProperties = {
  display: 'inline-block',
  padding: '5px 10px',
  borderRadius: 8,
  border: '1px solid #2a2a2a',
  background: '#111',
  color: '#fff',
  textDecoration: 'none',
  fontSize: 12,
};

const copyBtnStyle: React.CSSProperties = {
  padding: '3px 8px',
  borderRadius: 6,
  border: '1px solid #2a2a2a',
  background: '#111',
  color: '#aaa',
  cursor: 'pointer',
  fontSize: 11,
};
