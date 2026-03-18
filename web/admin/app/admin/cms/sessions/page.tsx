'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../../../lib/api';

type CmsSessionItem = {
  id: string;
  asset_id: string;
  status: string;
  policy_id: string;
  updated_at: string;
  graph_versions?: number;
  render_count?: number;
  manifest_count?: number;
};

type CmsSessionList = {
  items: CmsSessionItem[];
  next_cursor?: string | null;
};

type CmsSessionListEnvelope = {
  ok: boolean;
  data: CmsSessionList;
};

function unwrapList(response: CmsSessionList | CmsSessionListEnvelope): CmsSessionList {
  return 'data' in response ? response.data : response;
}

export default function CmsSessionsPage() {
  const [items, setItems] = useState<CmsSessionItem[]>([]);
  const [status, setStatus] = useState('');
  const [assetId, setAssetId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load() {
    const qs = new URLSearchParams();
    if (status) qs.set('status', status);
    if (assetId) qs.set('asset_id', assetId);
    const path = qs.toString() ? `/v1/admin/cms/sessions?${qs.toString()}` : '/v1/admin/cms/sessions';

    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<CmsSessionList | CmsSessionListEnvelope>(path);
      const payload = unwrapList(raw);
      setItems(payload.items ?? []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load CMS sessions');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load().catch(() => {});
  }, []);

  return (
    <div className="p-6 space-y-4">
      <div className="text-lg font-semibold">CMS Sessions</div>

      <div className="rounded-2xl border p-4 grid grid-cols-1 md:grid-cols-3 gap-2">
        <input
          className="rounded-xl border p-2 text-sm"
          placeholder="status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        />
        <input
          className="rounded-xl border p-2 text-sm"
          placeholder="asset_id"
          value={assetId}
          onChange={(e) => setAssetId(e.target.value)}
        />
        <button className="rounded-xl border px-3 py-2 text-sm" onClick={load}>
          Apply
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 text-sm p-3">
          {error}
        </div>
      )}

      <div className="rounded-2xl border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="text-left p-3">updated</th>
              <th className="text-left p-3">session</th>
              <th className="text-left p-3">asset</th>
              <th className="text-left p-3">status</th>
              <th className="text-left p-3">policy</th>
              <th className="text-left p-3">graphs</th>
              <th className="text-left p-3">renders</th>
              <th className="text-left p-3">manifests</th>
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id} className="border-t">
                <td className="p-3 font-mono text-xs">{s.updated_at}</td>
                <td className="p-3 font-mono">
                  <Link className="underline" href={`/admin/cms/sessions/${encodeURIComponent(s.id)}`}>
                    {s.id}
                  </Link>
                </td>
                <td className="p-3 font-mono text-xs">{s.asset_id}</td>
                <td className="p-3 font-mono text-xs">{s.status}</td>
                <td className="p-3 font-mono text-xs">{s.policy_id}</td>
                <td className="p-3 font-mono text-xs">{s.graph_versions ?? '—'}</td>
                <td className="p-3 font-mono text-xs">{s.render_count ?? '—'}</td>
                <td className="p-3 font-mono text-xs">{s.manifest_count ?? '—'}</td>
              </tr>
            ))}
            {items.length === 0 && !loading && (
              <tr>
                <td className="p-3 text-gray-600" colSpan={8}>
                  No sessions.
                </td>
              </tr>
            )}
            {loading && (
              <tr>
                <td className="p-3 text-gray-600" colSpan={8}>
                  Loading…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
