'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { apiFetch, ApiError } from '../../../lib/api';

interface AnchorJob {
  id: string;
  kind: string;
  chain_key: string;
  commitment_sha256: string;
  calldata_hex: string;
  status: 'prepared' | 'submitted' | 'confirmed' | 'failed';
  tx_hash: string | null;
  failure_code: string | null;
  failure_detail: string | null;
  verified_commitment_sha256: string | null;
  verify_checked_at: string | null;
  created_at: string;
  submitted_at: string | null;
  confirmed_at: string | null;
}

function statusBadge(status: string) {
  switch (status) {
    case 'confirmed':
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800">
          ✅ Confirmed
        </span>
      );
    case 'submitted':
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-yellow-100 text-yellow-800">
          ⏳ Submitted
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-red-100 text-red-800">
          ❌ Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-800">
          🔷 Prepared
        </span>
      );
  }
}

export default function AnchorJobsPage() {
  const [rows, setRows] = useState<AnchorJob[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [chainKeyFilter, setChainKeyFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (statusFilter) params.set('status', statusFilter);
      if (chainKeyFilter.trim()) params.set('chain_key', chainKeyFilter.trim());
      const data = await apiFetch<{ anchor_jobs: AnchorJob[] }>(
        `/v1/efos/anchor-jobs?${params}`
      );
      setRows(data.anchor_jobs ?? []);
    } catch (e: any) {
      setErr(e instanceof ApiError ? `${e.message} (${e.status})` : (e.message ?? 'Failed to load'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, chainKeyFilter]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">⚓ Anchor Jobs</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              On-chain commitment anchoring for the EFOS Ops Ledger
            </p>
          </div>
          <Link
            href="/efos/derivatives"
            className="text-sm text-blue-600 hover:underline"
          >
            ← EFOS Derivatives
          </Link>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-6">
        {/* Filters */}
        <div className="bg-white rounded-lg border border-gray-200 p-4 mb-6 flex flex-wrap gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Status</label>
            <select
              className="border border-gray-300 rounded px-3 py-1.5 text-sm"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All</option>
              <option value="prepared">Prepared</option>
              <option value="submitted">Submitted</option>
              <option value="confirmed">Confirmed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Chain Key</label>
            <input
              type="text"
              placeholder="e.g. ethereum:mainnet"
              className="border border-gray-300 rounded px-3 py-1.5 text-sm w-52"
              value={chainKeyFilter}
              onChange={(e) => setChainKeyFilter(e.target.value)}
            />
          </div>
          <button
            onClick={load}
            disabled={loading}
            className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Loading…' : '↺ Refresh'}
          </button>
          {err && (
            <span className="text-red-600 text-sm">{err}</span>
          )}
        </div>

        {/* Table */}
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-700">ID</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Status</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Kind</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Chain</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Commitment</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Tx Hash</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700">Created</th>
                <th className="text-left px-4 py-3 font-medium text-gray-700"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                    {loading ? 'Loading…' : 'No anchor jobs found'}
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <tr key={row.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">
                    {row.id.slice(0, 14)}…
                  </td>
                  <td className="px-4 py-3">{statusBadge(row.status)}</td>
                  <td className="px-4 py-3 text-gray-700">{row.kind}</td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-600">
                    {row.chain_key}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">
                    {row.commitment_sha256.slice(0, 12)}…
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-gray-500">
                    {row.tx_hash ? row.tx_hash.slice(0, 10) + '…' : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {new Date(row.created_at).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/efos/anchors/${row.id}`}
                      className="text-blue-600 hover:underline text-xs"
                    >
                      Detail →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {rows.length > 0 && (
          <p className="text-xs text-gray-400 mt-3 text-right">
            Showing {rows.length} job{rows.length !== 1 ? 's' : ''}
          </p>
        )}
      </main>
    </div>
  );
}
