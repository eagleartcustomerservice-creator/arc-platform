'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { request } from '../../lib/api-client';

type CmsSessionSummary = {
  id: string;
  asset_id: string;
  status: string;
  policy_id: string;
  updated_at: string;
  graph_versions: number;
  render_count: number;
  manifest_count: number;
};

type SessionListResponse = {
  ok: boolean;
  data: {
    items: CmsSessionSummary[];
    next_cursor: string | null;
  };
};

const STATUS_FILTERS = ['', 'draft', 'rendering', 'ready', 'exporting', 'exported', 'failed'] as const;

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
}

function statusPill(status: string): string {
  switch (status) {
    case 'ready':
    case 'exported':
      return 'bg-green-900/40 text-green-300 border border-green-700/70';
    case 'rendering':
    case 'exporting':
      return 'bg-blue-900/40 text-blue-300 border border-blue-700/70';
    case 'failed':
      return 'bg-red-900/40 text-red-300 border border-red-700/70';
    default:
      return 'bg-arc-bg-1 text-arc-text-2 border border-arc-border-1';
  }
}

export default function CmsSessionsTable() {
  const [sessions, setSessions] = useState<CmsSessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('');
  const [assetId, setAssetId] = useState<string>('');

  const query = useMemo(() => {
    const params = new URLSearchParams();
    params.set('limit', '100');
    if (status) params.set('status', status);
    if (assetId.trim()) params.set('asset_id', assetId.trim());
    return params.toString();
  }, [status, assetId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await request<SessionListResponse>(`/v1/admin/cms/sessions?${query}`);
      setSessions(res?.data?.items ?? []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load CMS sessions');
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3 items-end">
        <label className="flex flex-col gap-1 text-sm text-arc-text-2">
          Status
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="bg-arc-bg-2 border border-arc-border-1 rounded-lg px-3 py-2 text-arc-text-1"
          >
            {STATUS_FILTERS.map((v) => (
              <option key={v || 'all'} value={v}>
                {v || 'all'}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm text-arc-text-2">
          Asset ID
          <input
            value={assetId}
            onChange={(e) => setAssetId(e.target.value)}
            placeholder="asset_..."
            className="bg-arc-bg-2 border border-arc-border-1 rounded-lg px-3 py-2 text-arc-text-1 min-w-[220px]"
          />
        </label>

        <button
          onClick={load}
          className="px-4 py-2 rounded-lg border border-arc-border-1 text-arc-text-2 hover:text-arc-text-1 hover:border-arc-gold-dim"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/70 bg-red-900/30 p-4 text-sm text-red-300">
          {error}
        </div>
      )}

      {loading && !error && (
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-6 text-sm text-arc-text-3">
          Loading CMS sessions...
        </div>
      )}

      {!loading && !error && sessions.length === 0 && (
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-6 text-sm text-arc-text-3">
          No CMS sessions found for current filters.
        </div>
      )}

      {sessions.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-arc-border-1">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="bg-arc-bg-2 border-b border-arc-border-1 text-left">
                <th className="px-4 py-3 text-xs uppercase tracking-wider text-arc-text-3">Session</th>
                <th className="px-4 py-3 text-xs uppercase tracking-wider text-arc-text-3">Asset</th>
                <th className="px-4 py-3 text-xs uppercase tracking-wider text-arc-text-3">Status</th>
                <th className="px-4 py-3 text-xs uppercase tracking-wider text-arc-text-3">Policy</th>
                <th className="px-4 py-3 text-xs uppercase tracking-wider text-arc-text-3">Graphs</th>
                <th className="px-4 py-3 text-xs uppercase tracking-wider text-arc-text-3">Renders</th>
                <th className="px-4 py-3 text-xs uppercase tracking-wider text-arc-text-3">Manifests</th>
                <th className="px-4 py-3 text-xs uppercase tracking-wider text-arc-text-3">Updated</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {sessions.map((s, idx) => (
                <tr
                  key={s.id}
                  className={`${idx % 2 === 0 ? 'bg-arc-bg-1' : 'bg-arc-bg-2/30'} border-b border-arc-border-1 hover:bg-arc-bg-2/60`}
                >
                  <td className="px-4 py-3 font-mono text-arc-text-1">{s.id}</td>
                  <td className="px-4 py-3 font-mono text-arc-text-2">{s.asset_id}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs uppercase tracking-wide ${statusPill(s.status)}`}>
                      {s.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-arc-text-3">{s.policy_id}</td>
                  <td className="px-4 py-3 text-arc-text-2">{s.graph_versions}</td>
                  <td className="px-4 py-3 text-arc-text-2">{s.render_count}</td>
                  <td className="px-4 py-3 text-arc-text-2">{s.manifest_count}</td>
                  <td className="px-4 py-3 text-arc-text-3">{fmtDate(s.updated_at)}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/cms/sessions/${encodeURIComponent(s.id)}`}
                      className="px-3 py-1 rounded-lg border border-arc-border-1 hover:border-arc-gold-dim text-arc-text-2 hover:text-arc-text-1"
                    >
                      Open
                    </Link>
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
