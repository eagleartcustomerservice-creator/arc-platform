'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '../../../../lib/api';

// ── Types ──────────────────────────────────────────────────────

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
  anchor_integrity_ok?: number;
}

// ── Helpers ─────────────────────────────────────────────────────

function statusBadge(status: string) {
  switch (status) {
    case 'confirmed':
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800">
          Confirmed
        </span>
      );
    case 'submitted':
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-yellow-100 text-yellow-800">
          Submitted
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-800">
          Created
        </span>
      );
  }
}

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return `${Math.round(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${(diff / 3_600_000).toFixed(1)}h ago`;
  return `${Math.round(diff / 86_400_000)}d ago`;
}

// ── Page ────────────────────────────────────────────────────────

export default function TailBatchListPage() {
  const [batches, setBatches] = useState<BatchRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(0);
  const limit = 30;

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams();
      qs.set('limit', String(limit));
      qs.set('offset', String(page * limit));
      if (statusFilter) qs.set('status', statusFilter);
      const data = await apiFetch<{
        batches: BatchRecord[];
        total: number;
      }>(`/v1/efos/anchors/tail/batches?${qs}`);
      setBatches(data.batches ?? []);
      setTotal(data.total ?? 0);
    } catch (e: unknown) {
      setErr(
        e instanceof ApiError
          ? `${e.message} (${e.status})`
          : e instanceof Error
            ? e.message
            : 'Failed to load',
      );
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  // Auto-refresh every 10s
  useEffect(() => {
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">
              Tail Anchor Batches
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              Periodic Merkle batch commitments for attestation event-chain tails
            </p>
          </div>
          <Link
            href="/efos/anchors"
            className="text-sm text-blue-600 hover:underline"
          >
            Anchor Jobs
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-6 space-y-4">
        {/* Stats row */}
        <div className="flex gap-4">
          <div className="bg-white rounded-lg border border-gray-200 px-4 py-3 flex-1">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Total</p>
            <p className="text-2xl font-bold text-gray-900 font-mono">{total}</p>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 px-4 py-3 flex-1">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Confirmed</p>
            <p className="text-2xl font-bold text-green-700 font-mono">
              {batches.filter((b) => b.status === 'confirmed').length}
            </p>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 px-4 py-3 flex-1">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Submitted</p>
            <p className="text-2xl font-bold text-yellow-700 font-mono">
              {batches.filter((b) => b.status === 'submitted').length}
            </p>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 px-4 py-3 flex-1">
            <p className="text-xs text-gray-400 uppercase tracking-wide">Created</p>
            <p className="text-2xl font-bold text-blue-700 font-mono">
              {batches.filter((b) => b.status === 'created').length}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3">
          <label className="text-sm text-gray-600">Status:</label>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(0);
            }}
            className="border border-gray-300 rounded px-2.5 py-1.5 text-sm"
          >
            <option value="">All</option>
            <option value="created">Created</option>
            <option value="submitted">Submitted</option>
            <option value="confirmed">Confirmed</option>
          </select>
          <button
            onClick={() => load()}
            disabled={loading}
            className="ml-auto text-sm px-3 py-1.5 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-50"
          >
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>

        {/* Error */}
        {err && (
          <div className="rounded p-3 bg-red-50 border border-red-200 text-sm text-red-700">
            {err}
          </div>
        )}

        {/* Table */}
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50 text-gray-500 uppercase tracking-wide text-xs">
                  <th className="text-left px-4 py-3 font-medium">Batch ID</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-left px-4 py-3 font-medium">Integrity</th>
                  <th className="text-left px-4 py-3 font-medium">Chain</th>
                  <th className="text-left px-4 py-3 font-medium">Cadence</th>
                  <th className="text-right px-4 py-3 font-medium">Leaves</th>
                  <th className="text-left px-4 py-3 font-medium">Merkle Root</th>
                  <th className="text-left px-4 py-3 font-medium">Tx Hash</th>
                  <th className="text-left px-4 py-3 font-medium">Window</th>
                  <th className="text-left px-4 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {batches.map((b) => (
                  <tr key={b.batch_id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <Link
                        href={`/efos/anchors/tail/${b.batch_id}`}
                        className="font-mono text-xs text-blue-600 hover:underline"
                      >
                        {b.batch_id.length > 16
                          ? `${b.batch_id.slice(0, 8)}...${b.batch_id.slice(-6)}`
                          : b.batch_id}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{statusBadge(b.status)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-bold ${
                          b.anchor_integrity_ok
                            ? 'bg-green-50 text-green-700 border border-green-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {b.anchor_integrity_ok ? 'OK' : 'FAIL'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-700">
                      {b.chain_id}/{b.network}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">{b.cadence}</td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-gray-800">
                      {b.leaf_count}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">
                      {b.merkle_root.slice(0, 12)}...
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-500">
                      {b.tx_hash ? `${b.tx_hash.slice(0, 12)}...` : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      {new Date(b.window_start_at).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      —{' '}
                      {new Date(b.window_end_at).toLocaleString(undefined, {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-400">{relTime(b.created_at)}</td>
                  </tr>
                ))}
                {batches.length === 0 && !loading && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-gray-400">
                      No tail anchor batches found.
                    </td>
                  </tr>
                )}
                {loading && batches.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-gray-400">
                      Loading...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100 text-xs text-gray-500">
              <span>
                Page {page + 1} of {totalPages} ({total} total)
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage(Math.max(0, page - 1))}
                  disabled={page === 0}
                  className="px-2.5 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
                  disabled={page >= totalPages - 1}
                  className="px-2.5 py-1 border border-gray-300 rounded hover:bg-gray-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
