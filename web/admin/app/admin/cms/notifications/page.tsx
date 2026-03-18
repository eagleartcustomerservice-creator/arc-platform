'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../../../lib/api';

type CmsNotification = {
  id: string;
  kind: string;
  action_id: string;
  approval_request_id: string;
  incident_id: string | null;
  session_id: string | null;
  recipient: string;
  status: string;
  error: string | null;
  created_at: string;
  sent_at: string | null;
};

type Paging = {
  total: number;
  limit: number;
  offset: number;
  has_prev: boolean;
  has_next: boolean;
};

const LIMIT = 50;

export default function CmsNotificationsPage() {
  const [status, setStatus] = useState('failed');
  const [kind, setKind] = useState('');
  const [rows, setRows] = useState<CmsNotification[]>([]);
  const [paging, setPaging] = useState<Paging | null>(null);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [retryBusyId, setRetryBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; ok: boolean } | null>(null);

  const load = useCallback(async (nextOffset = 0) => {
    setBusy(true);
    try {
      let url = `/v1/admin/cms/notifications?limit=${LIMIT}&offset=${nextOffset}`;
      if (status) url += `&status=${encodeURIComponent(status)}`;
      if (kind) url += `&kind=${encodeURIComponent(kind)}`;
      const res = await apiFetch<{ data: { notifications: CmsNotification[]; paging: Paging } }>(url);
      const d = res?.data ?? res;
      setRows(d?.notifications ?? []);
      setPaging(d?.paging ?? null);
      setOffset(nextOffset);
    } catch {
      setToast({ message: 'Failed to load notifications', ok: false });
    } finally {
      setBusy(false);
    }
  }, [status, kind]);

  useEffect(() => { load(0); }, [load]);

  async function retry(id: string) {
    setRetryBusyId(id);
    try {
      await apiFetch(`/v1/admin/cms/notifications/${id}/retry`, { method: 'POST' });
      setToast({ message: `Retried ${id}`, ok: true });
      await load(offset);
    } catch (e: any) {
      setToast({ message: `Retry failed: ${e?.message ?? e}`, ok: false });
    } finally {
      setRetryBusyId(null);
    }
  }

  // Auto-clear toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <div className="space-y-4 p-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold">CMS Notifications</h1>
          <p className="mt-1 text-xs opacity-70">Audit trail and retry for cooldown email notifications.</p>
        </div>

        <div className="flex items-center gap-2">
          <select
            className="rounded-xl border px-3 py-2 text-xs"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="failed">Failed</option>
            <option value="pending">Pending</option>
            <option value="sent">Sent</option>
          </select>

          <select
            className="rounded-xl border px-3 py-2 text-xs"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="">All kinds</option>
            <option value="cooldown_started">cooldown_started</option>
            <option value="cooldown_ready">cooldown_ready</option>
          </select>

          <button
            className="rounded-xl border px-3 py-2 text-xs hover:bg-gray-50 disabled:opacity-50"
            onClick={() => load(0)}
            disabled={busy}
          >
            {busy ? 'Loading\u2026' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Toast */}
      {toast && (
        <div className={`rounded-lg px-4 py-2 text-xs font-medium ${toast.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
          {toast.message}
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border">
        <div className="grid grid-cols-12 gap-2 border-b px-4 py-3 text-xs font-semibold text-gray-500">
          <div className="col-span-2">Created</div>
          <div className="col-span-2">Kind</div>
          <div className="col-span-2">Recipient</div>
          <div className="col-span-2">Session</div>
          <div className="col-span-2">Status</div>
          <div className="col-span-2 text-right">Actions</div>
        </div>

        {rows.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs opacity-60">
            {busy ? 'Loading\u2026' : 'No notifications match the current filters.'}
          </div>
        ) : (
          rows.map((r) => (
            <div key={r.id} className="grid grid-cols-12 gap-2 border-b px-4 py-3 text-xs last:border-b-0">
              <div className="col-span-2 opacity-70 tabular-nums">
                {r.created_at?.replace('T', ' ').slice(0, 19) ?? '\u2014'}
              </div>
              <div className="col-span-2">
                <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  r.kind === 'cooldown_ready' ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800'
                }`}>
                  {r.kind}
                </span>
              </div>
              <div className="col-span-2 break-all">{r.recipient}</div>
              <div className="col-span-2">
                {r.session_id ? (
                  <a className="underline hover:text-blue-700" href={`/admin/cms/sessions/${r.session_id}`}>
                    {r.session_id}
                  </a>
                ) : '\u2014'}
              </div>
              <div className="col-span-2">
                <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  r.status === 'sent' ? 'bg-green-100 text-green-800'
                    : r.status === 'failed' ? 'bg-red-100 text-red-800'
                    : 'bg-yellow-100 text-yellow-800'
                }`}>
                  {r.status}
                </span>
                {r.error && (
                  <div className="mt-1 break-all text-[10px] text-red-600">{r.error}</div>
                )}
              </div>
              <div className="col-span-2 flex justify-end">
                {(r.status === 'failed' || r.status === 'pending') && (
                  <button
                    className="rounded-xl border px-3 py-1.5 text-[10px] font-semibold hover:bg-gray-50 disabled:opacity-50"
                    disabled={retryBusyId === r.id}
                    onClick={() => retry(r.id)}
                  >
                    {retryBusyId === r.id ? 'Retrying\u2026' : 'Retry'}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination */}
      {paging && paging.total > 0 && (
        <div className="flex items-center justify-between text-xs">
          <span className="opacity-70">
            Showing {offset + 1}\u2013{offset + rows.length} of {paging.total}
          </span>
          <div className="flex gap-2">
            <button
              className="rounded-xl border px-3 py-2 text-xs disabled:opacity-50"
              onClick={() => load(Math.max(0, offset - LIMIT))}
              disabled={busy || !paging.has_prev}
            >
              Prev
            </button>
            <button
              className="rounded-xl border px-3 py-2 text-xs disabled:opacity-50"
              onClick={() => load(offset + LIMIT)}
              disabled={busy || !paging.has_next}
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
