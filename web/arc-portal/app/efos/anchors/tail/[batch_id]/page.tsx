'use client';

/**
 * Tail Anchor Batch Detail — Admin Page
 *
 * Shows full batch metadata + ordered leaves table.
 * Each leaf has a "Get proof ↗" link that calls the proof endpoint directly.
 *
 * Route: /efos/anchors/tail/[batch_id]
 * API:   GET /v1/efos/anchors/tail/batches/:id
 */

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

interface BatchRecord {
  batch_id: string;
  chain_id: string;
  network: string;
  cadence: string;
  window_start_at: string;
  window_end_at: string;
  leaf_count: number;
  merkle_root: string;
  payload_sha256: string;
  status: string;
  tx_hash: string | null;
  submitted_at: string | null;
  confirmed_at: string | null;
  created_at: string;
}

interface LeafRow {
  leaf_index: number;
  attestation_id: string;
  tail_event_hash: string;
  event_count: number;
  last_event_at: string;
  leaf_hash: string;
}

export default function TailAnchorBatchDetailPage() {
  const params = useParams<{ batch_id: string }>();
  const batch_id = params.batch_id;

  const [batch, setBatch] = useState<BatchRecord | null>(null);
  const [leaves, setLeaves] = useState<LeafRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(
        `${API}/v1/efos/anchors/tail/batches/${encodeURIComponent(batch_id)}`,
        { cache: 'no-store' },
      );
      const json = await res.json();
      if (!json?.ok) throw new Error(json?.error?.message ?? 'Failed to load batch.');
      setBatch(json.batch);
      setLeaves(json.leaves ?? []);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }, [batch_id]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex justify-between items-center flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1">Tail Anchor Batch</h1>
          <p className="font-mono text-xs text-arc-text-3 mt-1">{batch_id}</p>
        </div>
        <div className="flex gap-3">
          <Link href="/efos/anchors/tail" style={linkBtnStyle}>← Back</Link>
          <button onClick={load} disabled={loading} style={btnStyle}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      {err && (
        <div className="mb-4 p-3 rounded-xl border border-red-800 bg-red-950 text-red-300 text-sm">
          {err}
        </div>
      )}

      {batch && (
        <>
          {/* Batch metadata */}
          <div className="mb-6 p-5 border border-arc-border-2 rounded-xl bg-arc-bg-1">
            <div className="grid grid-cols-2 gap-3">
              <Field k="Chain / Network" v={`${batch.chain_id} / ${batch.network}`} />
              <Field k="Cadence" v={batch.cadence} />
              <Field
                k="Window"
                v={`${batch.window_start_at} → ${batch.window_end_at}`}
                mono
              />
              <Field k="Status" v={batch.status} />
              <Field k="Leaf count" v={String(batch.leaf_count)} mono />
              <Field k="Merkle root" v={batch.merkle_root} mono copyable />
              <Field k="Payload sha256" v={batch.payload_sha256} mono copyable />
              <Field k="Tx hash" v={batch.tx_hash ?? '—'} mono copyable={!!batch.tx_hash} />
              {batch.submitted_at && <Field k="Submitted at" v={batch.submitted_at} mono />}
              {batch.confirmed_at && <Field k="Confirmed at" v={batch.confirmed_at} mono />}
            </div>
          </div>

          {/* Leaves */}
          <div className="border border-arc-border-2 rounded-xl overflow-hidden bg-arc-bg-1">
            <div className="px-4 py-3 border-b border-arc-border-2">
              <span className="font-semibold text-sm text-arc-text-1">
                Leaves ({leaves.length})
              </span>
            </div>
            <table className="w-full border-collapse">
              <thead>
                <tr className="text-left text-xs text-arc-text-3 border-b border-arc-border-2">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Attestation ID</th>
                  <th className="px-4 py-3">Tail hash</th>
                  <th className="px-4 py-3">Events</th>
                  <th className="px-4 py-3">Last event</th>
                  <th className="px-4 py-3">Proof</th>
                </tr>
              </thead>
              <tbody>
                {leaves.map((l) => (
                  <tr
                    key={`${l.leaf_index}-${l.attestation_id}`}
                    className="border-t border-arc-border-2 hover:bg-arc-bg-2 transition-colors"
                  >
                    <td className="px-4 py-3 align-top">
                      <span className="font-mono text-xs text-arc-text-2">{l.leaf_index}</span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className="font-mono text-xs text-arc-text-1">{l.attestation_id}</span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span
                        className="font-mono text-xs text-arc-text-2"
                        title={l.tail_event_hash}
                      >
                        {String(l.tail_event_hash).slice(0, 10)}…
                        {String(l.tail_event_hash).slice(-8)}
                      </span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className="font-mono text-xs text-arc-text-2">{l.event_count}</span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <span className="font-mono text-xs text-arc-text-2">{l.last_event_at}</span>
                    </td>
                    <td className="px-4 py-3 align-top">
                      <a
                        href={`${API}/v1/efos/anchors/tail/proof?batch_id=${encodeURIComponent(batch_id)}&attestation_id=${encodeURIComponent(l.attestation_id)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={linkBtnStyle}
                      >
                        Get proof ↗
                      </a>
                    </td>
                  </tr>
                ))}
                {leaves.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-sm text-arc-text-3 text-center">
                      No leaves found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ── Sub-components ───────────────────────────────────────────────

function Field({
  k,
  v,
  mono,
  copyable,
}: {
  k: string;
  v: string;
  mono?: boolean;
  copyable?: boolean;
}) {
  return (
    <div className="p-3 border border-arc-border-2 rounded-lg bg-arc-bg-2">
      <div className="text-xs text-arc-text-3 mb-1">{k}</div>
      <div className="flex items-center gap-2">
        <span
          className={`text-xs text-arc-text-1 break-all ${mono ? 'font-mono' : ''}`}
        >
          {v}
        </span>
        {copyable && v !== '—' && <CopyButton text={v} />}
      </div>
    </div>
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
    <button onClick={copy} style={copyBtnStyle} className="shrink-0">
      {copied ? '✓' : 'Copy'}
    </button>
  );
}

// ── Styles ───────────────────────────────────────────────────────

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
