'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../../../lib/api';

type ApprovalRow = {
  id: string;
  action_id: string;
  reason: string;
  status: string;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  action_type?: string;
  subject_type?: string;
  subject_id?: string;
};

type Paging = {
  total: number;
  limit: number;
  offset: number;
  has_prev: boolean;
  has_next: boolean;
};

const PAGE_SIZE = 25;
const STATUS_TABS = ['all', 'pending', 'approved', 'rejected'] as const;
const SUBJECT_TYPES = ['', 'cms_session', 'cms_incident', 'cms_render'] as const;

export default function CmsApprovalsPage() {
  const [rows, setRows] = useState<ApprovalRow[]>([]);
  const [paging, setPaging] = useState<Paging | null>(null);
  const [tab, setTab] = useState<string>('pending');
  const [search, setSearch] = useState('');
  const [subjectType, setSubjectType] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [sort, setSort] = useState<'created_at' | 'decided_at'>('created_at');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [offset, setOffset] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [decideBusy, setDecideBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);

  // Bulk mode
  const [bulkMode, setBulkMode] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const selectedIds = useMemo(() => Object.keys(selected).filter((k) => selected[k]), [selected]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [lastBulkResult, setLastBulkResult] = useState<any | null>(null);
  const [failuresOnly, setFailuresOnly] = useState(false);

  // Track current filter state in a ref so load() always sees latest values
  const filtersRef = useRef({ tab, search, subjectType, subjectId, sort, order });
  filtersRef.current = { tab, search, subjectType, subjectId, sort, order };

  const loadPendingCount = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/v1/admin/cms/approvals/pending-count');
      const d = res?.data ?? res;
      setPendingCount(Number(d?.pending ?? 0));
    } catch {
      // non-fatal
    }
  }, []);

  const load = useCallback(async (pageOffset?: number) => {
    const ofs = pageOffset ?? offset;
    const f = filtersRef.current;
    setBusy(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (f.tab !== 'all') qs.set('status', f.tab);
      if (f.search.trim()) qs.set('q', f.search.trim());
      if (f.subjectType && f.subjectId.trim()) {
        qs.set('subject_type', f.subjectType);
        qs.set('subject_id', f.subjectId.trim());
      }
      qs.set('sort', f.sort);
      qs.set('order', f.order);
      qs.set('limit', String(PAGE_SIZE));
      qs.set('offset', String(ofs));

      const raw = await apiFetch<any>(`/v1/admin/cms/approvals?${qs.toString()}`);
      const d = raw?.data ?? raw;
      setRows(d?.approvals ?? []);
      setPaging(d?.paging ?? null);
      if (pageOffset !== undefined) setOffset(pageOffset);
    } catch (e: any) {
      setError(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }, [offset]);

  // Reload on tab / sort / order change (reset to page 0)
  useEffect(() => { setOffset(0); load(0); }, [tab, sort, order]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadPendingCount(); }, [loadPendingCount]);

  function applyFilters() { setOffset(0); load(0); }

  function focusSubject(type: string, id: string) {
    setSubjectType(type);
    setSubjectId(id);
    filtersRef.current = { ...filtersRef.current, subjectType: type, subjectId: id };
    setOffset(0);
    load(0);
  }

  function clearSubjectFilter() {
    setSubjectType('');
    setSubjectId('');
    filtersRef.current = { ...filtersRef.current, subjectType: '', subjectId: '' };
    setOffset(0);
    load(0);
  }

  async function decide(aprId: string, decision: 'approved' | 'rejected') {
    setDecideBusy(aprId);
    try {
      await apiFetch(`/v1/admin/cms/approvals/${aprId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      setToast({ msg: `${decision === 'approved' ? 'Approved' : 'Rejected'}: ${aprId}`, ok: decision === 'approved' });
      await Promise.all([load(), loadPendingCount()]);
    } catch (e: any) {
      setToast({ msg: e?.message ?? String(e), ok: false });
    } finally {
      setDecideBusy(null);
    }
  }

  async function bulkDecide(decision: 'approved' | 'rejected', ids?: string[]) {
    const targetIds = ids ?? selectedIds;
    if (!targetIds.length) return;
    setBulkBusy(true);
    try {
      const raw = await apiFetch<any>('/v1/admin/cms/approvals/decide-bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, approval_request_ids: targetIds }),
      });
      const d = raw?.data ?? raw;
      const results: Array<{ id: string; ok: boolean; error?: string }> = d?.results ?? [];
      const okCount = results.filter((x) => x.ok).length;
      const failCount = results.filter((x) => !x.ok).length;
      const label = decision === 'approved' ? 'Bulk approved' : 'Bulk rejected';
      setToast({ msg: `${label}: ${okCount} ok${failCount > 0 ? `, ${failCount} failed` : ''}`, ok: failCount === 0 });

      // Persist full result for export
      const bulkResult = {
        ...d,
        client: {
          exported_at: new Date().toISOString(),
          filter_context: {
            status: tab,
            sort,
            order,
            limit: PAGE_SIZE,
            offset,
            search: search.trim() || null,
            subject_type: subjectType.trim() || null,
            subject_id: subjectId.trim() || null,
          },
        },
      };
      setLastBulkResult(bulkResult);

      // Auto-disable failures-only view when no failures remain
      if (failCount === 0) setFailuresOnly(false);

      // Optimistic: remove succeeded rows from current list
      const okSet = new Set(results.filter((x) => x.ok).map((x) => x.id));
      setRows((prev) => prev.filter((r) => !okSet.has(r.id)));
      setSelected({});
      await loadPendingCount();
    } catch (e: any) {
      setToast({ msg: e?.message ?? String(e), ok: false });
    } finally {
      setBulkBusy(false);
    }
  }

  function getFailedIds(result: any): string[] {
    return (result?.results ?? []).filter((x: any) => !x.ok).map((x: any) => x.id);
  }

  function failureFor(id: string): string | null {
    const results: any[] = lastBulkResult?.results ?? [];
    const r = results.find((x: any) => x.id === id);
    if (!r) return null;
    return r.ok ? null : (r.error ?? 'failed');
  }

  function selectFailuresOnPage() {
    const failedSet = new Set(getFailedIds(lastBulkResult));
    const next: Record<string, boolean> = {};
    for (const r of rows) {
      if (failedSet.has(r.id)) next[r.id] = true;
    }
    setSelected(next);
  }

  const failedIdSet = useMemo(() => new Set(getFailedIds(lastBulkResult)), [lastBulkResult]);
  const failedCount = failedIdSet.size;

  const visibleRows = useMemo(() => {
    if (!failuresOnly || !failedIdSet.size) return rows;
    return rows.filter((r) => failedIdSet.has(r.id));
  }, [rows, failuresOnly, failedIdSet]);

  function downloadBlob(filename: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function downloadJson() {
    if (!lastBulkResult) return;
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    downloadBlob(
      `cms-approvals-bulk-${ts}.json`,
      new Blob([JSON.stringify(lastBulkResult, null, 2)], { type: 'application/json' }),
    );
  }

  function downloadCsv() {
    const results: any[] = lastBulkResult?.results;
    if (!results?.length) return;
    const headers = ['id', 'ok', 'action_id', 'action_status', 'error'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.join(',')];
    for (const r of results) {
      lines.push([esc(r.id), esc(r.ok), esc(r.action_id), esc(r.action_status), esc(r.error)].join(','));
    }
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    downloadBlob(
      `cms-approvals-bulk-${ts}.csv`,
      new Blob([lines.join('\n')], { type: 'text/csv' }),
    );
  }

  const pendingRows = visibleRows.filter((r) => r.status === 'pending');

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">CMS Approvals</h1>
        <div className="flex items-center gap-3 text-sm">
          <span className="opacity-60">Pending:</span>
          <span className={`inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-full px-2 text-xs font-semibold ${pendingCount > 0 ? 'bg-amber-100 text-amber-800' : 'bg-zinc-100 text-zinc-500'}`}>
            {pendingCount}
          </span>
        </div>
      </div>

      {/* Tabs + Search + Sort */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border">
          {STATUS_TABS.map((s) => (
            <button
              key={s}
              className={`px-3 py-1.5 text-xs font-medium capitalize transition-colors ${tab === s ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-50'} ${s === STATUS_TABS[0] ? 'rounded-l-lg' : ''} ${s === STATUS_TABS[STATUS_TABS.length - 1] ? 'rounded-r-lg' : ''}`}
              onClick={() => setTab(s)}
            >
              {s}
            </button>
          ))}
        </div>

        <input
          className="w-52 rounded-lg border px-3 py-1.5 text-xs placeholder:text-zinc-400"
          placeholder="Search reason or action_id..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') applyFilters(); }}
        />
        <button className="rounded-lg border px-3 py-1.5 text-xs hover:bg-zinc-50" onClick={applyFilters} disabled={busy}>
          {busy ? 'Loading...' : 'Search'}
        </button>

        <div className="ml-auto flex items-center gap-2">
          <span className="text-[10px] text-zinc-400">Sort:</span>
          <select
            className="rounded-lg border px-2 py-1 text-xs"
            value={sort}
            onChange={(e) => setSort(e.target.value as 'created_at' | 'decided_at')}
          >
            <option value="created_at">Created</option>
            <option value="decided_at">Decided</option>
          </select>
          <button
            className="rounded-lg border px-2 py-1 text-xs hover:bg-zinc-50"
            onClick={() => setOrder(order === 'desc' ? 'asc' : 'desc')}
            title={`Currently ${order} — click to toggle`}
          >
            {order === 'desc' ? '\u2193 Newest' : '\u2191 Oldest'}
          </button>
        </div>
      </div>

      {/* Subject filter */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-500">Subject:</span>
        <select
          className="rounded-lg border px-2 py-1 text-xs"
          value={subjectType}
          onChange={(e) => setSubjectType(e.target.value)}
        >
          <option value="">All subjects</option>
          {SUBJECT_TYPES.filter(Boolean).map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <input
          className="w-64 rounded-lg border px-2 py-1 text-xs placeholder:text-zinc-400 disabled:opacity-40"
          placeholder="subject_id (e.g. cms_... or inc_...)"
          value={subjectId}
          onChange={(e) => setSubjectId(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') applyFilters(); }}
          disabled={!subjectType}
        />
        <button className="rounded-lg border px-2 py-1 text-xs hover:bg-zinc-50" onClick={applyFilters} disabled={busy || !subjectType}>
          Apply
        </button>
        {(subjectType || subjectId) && (
          <button className="rounded-lg border px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-50" onClick={clearSubjectFilter}>
            Clear
          </button>
        )}
      </div>

      {/* Bulk mode controls */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={bulkMode}
            onChange={(e) => { setBulkMode(e.target.checked); setSelected({}); }}
          />
          Bulk mode
        </label>
        {bulkMode && (
          <>
            <label className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={failuresOnly}
                onChange={(e) => setFailuresOnly(e.target.checked)}
                disabled={!lastBulkResult || failedCount === 0}
              />
              Failures only
            </label>
            {lastBulkResult && (
              <span className="text-xs text-zinc-400">Failures: {failedCount}</span>
            )}
            <span className="mx-1 h-4 border-l" />
            <span className="text-xs text-zinc-500">Selected: {selectedIds.length}</span>
            <button
              className="rounded-lg border px-2.5 py-1 text-xs hover:bg-zinc-50 disabled:opacity-30"
              onClick={() => setSelected(Object.fromEntries(pendingRows.map((r) => [r.id, true])))}
              disabled={bulkBusy || pendingRows.length === 0}
            >
              Select page
            </button>
            <button
              className="rounded-lg border px-2.5 py-1 text-xs hover:bg-zinc-50 disabled:opacity-30"
              onClick={() => setSelected({})}
              disabled={bulkBusy || selectedIds.length === 0}
            >
              Clear
            </button>
            <button
              className="rounded-lg border border-green-300 bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700 hover:bg-green-100 disabled:opacity-30"
              onClick={() => bulkDecide('approved')}
              disabled={bulkBusy || selectedIds.length === 0}
            >
              {bulkBusy ? '\u2026' : `Bulk approve (${selectedIds.length})`}
            </button>
            <button
              className="rounded-lg border border-red-300 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-30"
              onClick={() => bulkDecide('rejected')}
              disabled={bulkBusy || selectedIds.length === 0}
            >
              {bulkBusy ? '\u2026' : `Bulk reject (${selectedIds.length})`}
            </button>
            {lastBulkResult && (
              <>
                <span className="mx-1 h-4 border-l" />
                {failedCount > 0 && (
                  <button
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 hover:bg-amber-100 disabled:opacity-30"
                    onClick={selectFailuresOnPage}
                    disabled={bulkBusy || rows.length === 0}
                    title="Select failed approvals visible on this page"
                  >
                    Select failures ({failedCount})
                  </button>
                )}
                {selectedIds.length > 0 && lastBulkResult.decision && (
                  <button
                    className="rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-30"
                    onClick={() => bulkDecide(lastBulkResult.decision as 'approved' | 'rejected', selectedIds)}
                    disabled={bulkBusy}
                    title={`Retry ${lastBulkResult.decision} on selected approvals`}
                  >
                    {bulkBusy ? '\u2026' : `Retry selected (${selectedIds.length})`}
                  </button>
                )}
                <span className="mx-1 h-4 border-l" />
                <button
                  className="rounded-lg border px-2.5 py-1 text-xs hover:bg-zinc-50"
                  onClick={downloadJson}
                  title="Download last bulk decision results as JSON"
                >
                  JSON
                </button>
                <button
                  className="rounded-lg border px-2.5 py-1 text-xs hover:bg-zinc-50"
                  onClick={downloadCsv}
                  title="Download last bulk decision results as CSV"
                >
                  CSV
                </button>
              </>
            )}
          </>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div className={`rounded-lg border px-4 py-2 text-xs ${toast.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
          {toast.msg}
          <button className="ml-2 opacity-50 hover:opacity-100" onClick={() => setToast(null)}>dismiss</button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">{error}</div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-zinc-50 text-zinc-500">
            <tr>
              {bulkMode && <th className="px-3 py-2 font-medium w-8"></th>}
              <th className="px-3 py-2 font-medium">ID</th>
              <th className="px-3 py-2 font-medium">Reason</th>
              <th className="px-3 py-2 font-medium">Subject</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Decided By</th>
              <th className="px-3 py-2 font-medium">Created</th>
              <th className="px-3 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {visibleRows.length === 0 && (
              <tr><td colSpan={bulkMode ? 8 : 7} className="px-3 py-6 text-center text-zinc-400">{busy ? 'Loading...' : failuresOnly ? 'No failures on this page' : 'No approval requests found'}</td></tr>
            )}
            {visibleRows.map((r) => (
              <tr key={r.id} className={`hover:bg-zinc-50/50 ${selected[r.id] ? 'bg-blue-50/50' : ''}`}>
                {bulkMode && (
                  <td className="px-3 py-2">
                    {r.status === 'pending' ? (
                      <input
                        type="checkbox"
                        checked={!!selected[r.id]}
                        onChange={(e) => setSelected((prev) => ({ ...prev, [r.id]: e.target.checked }))}
                      />
                    ) : (
                      <span className="text-zinc-200">{'\u2014'}</span>
                    )}
                  </td>
                )}
                <td className="px-3 py-2 font-mono text-[10px] text-zinc-500">{r.id}</td>
                <td className="max-w-xs truncate px-3 py-2">{r.reason}</td>
                <td className="px-3 py-2">
                  {r.subject_type ? (
                    <button
                      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] text-zinc-600 hover:bg-zinc-100"
                      onClick={() => focusSubject(r.subject_type!, r.subject_id!)}
                      title={`Focus inbox on ${r.subject_type}:${r.subject_id}`}
                    >
                      <span className="font-medium">{r.subject_type}</span>
                      <span className="max-w-[6rem] truncate font-mono opacity-60">{r.subject_id}</span>
                    </button>
                  ) : (
                    <span className="text-zinc-300">{'\u2014'}</span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    r.status === 'pending' ? 'bg-amber-100 text-amber-800' :
                    r.status === 'approved' ? 'bg-green-100 text-green-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                    {r.status}
                  </span>
                  {failureFor(r.id) && (
                    <div className="mt-0.5 text-[10px] text-red-500">{failureFor(r.id)}</div>
                  )}
                </td>
                <td className="px-3 py-2 text-zinc-500">{r.decided_by ?? '\u2014'}</td>
                <td className="px-3 py-2 text-zinc-400">{r.created_at?.slice(0, 19)}</td>
                <td className="px-3 py-2">
                  {r.status === 'pending' ? (
                    <div className="flex gap-1">
                      <button
                        className="rounded border border-green-300 bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-700 hover:bg-green-100 disabled:opacity-40"
                        onClick={() => decide(r.id, 'approved')}
                        disabled={decideBusy === r.id}
                      >
                        Approve
                      </button>
                      <button
                        className="rounded border border-red-300 bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-40"
                        onClick={() => decide(r.id, 'rejected')}
                        disabled={decideBusy === r.id}
                      >
                        Reject
                      </button>
                    </div>
                  ) : (
                    <span className="text-zinc-300">{'\u2014'}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between">
        <div className="text-xs text-zinc-400">
          {paging
            ? `Showing ${paging.total === 0 ? 0 : paging.offset + 1}\u2013${paging.offset + rows.length} of ${paging.total}`
            : '\u2014'}
        </div>
        <div className="flex items-center gap-2">
          <button
            className="rounded-lg border px-3 py-1.5 text-xs hover:bg-zinc-50 disabled:opacity-30"
            onClick={() => { const prev = Math.max(0, offset - PAGE_SIZE); setOffset(prev); load(prev); }}
            disabled={busy || !paging?.has_prev}
          >
            Prev
          </button>
          <button
            className="rounded-lg border px-3 py-1.5 text-xs hover:bg-zinc-50 disabled:opacity-30"
            onClick={() => { const next = offset + PAGE_SIZE; setOffset(next); load(next); }}
            disabled={busy || !paging?.has_next}
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
