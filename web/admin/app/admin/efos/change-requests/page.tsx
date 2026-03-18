'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '../../../../lib/api';

// ── Types ────────────────────────────────────────────────────────

interface CRRow {
  change_request_id: string;
  recommendation_id: string | null;
  kind: string;
  status: string;
  title: string;
  rationale: string;
  proposed_change_hash: string;
  policy_snapshot_version: number | null;
  policy_snapshot_hash: string | null;
  proposed_by: string;
  approved_by: string | null;
  applied_by: string | null;
  proposed_at: string;
  approved_at: string | null;
  applied_at: string | null;
  rejected_at: string | null;
  reject_reason: string | null;
}

interface CRDetail extends CRRow {
  proposed_change_json: string;
}

interface CREvent {
  event_id: string;
  kind: string;
  actor: string;
  details_json: string;
  created_at: string;
}

// ── Inner page ──────────────────────────────────────────────────

function ChangeRequestsInner() {
  const sp = useSearchParams();
  const router = useRouter();

  const statusFilter = sp.get('status') ?? 'proposed';
  const highlight = sp.get('highlight') ?? '';

  const [rows, setRows] = useState<CRRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Detail modal
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CRDetail | null>(null);
  const [events, setEvents] = useState<CREvent[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  function setParam(k: string, v: string) {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set(k, v);
    else u.searchParams.delete(k);
    router.push(u.pathname + '?' + u.searchParams.toString());
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  }

  // ── Load list ─────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams({ status: statusFilter, limit: '100' });
      const data = await apiFetch<{ rows: CRRow[] }>(
        `/v1/efos/change-requests?${qs}`,
      );
      setRows(data.rows ?? []);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  // Open highlight on first render
  useEffect(() => {
    if (highlight) {
      openDetail(highlight);
    }

  }, [highlight]);

  // ── Load detail ───────────────────────────────────────────────
  async function openDetail(id: string) {
    setDetailId(id);
    setDetailLoading(true);
    setDetail(null);
    setEvents([]);
    setRejectReason('');
    try {
      const data = await apiFetch<{ change_request: CRDetail; events: CREvent[] }>(
        `/v1/efos/change-requests/${encodeURIComponent(id)}`,
      );
      setDetail(data.change_request ?? null);
      setEvents(data.events ?? []);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : 'Failed to load CR detail');
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    if (actionBusy) return;
    setDetailId(null);
    setDetail(null);
    setEvents([]);
  }

  // ── Actions ───────────────────────────────────────────────────
  async function doAction(action: 'approve' | 'apply' | 'reject' | 'cancel') {
    if (!detailId) return;
    setActionBusy(true);
    setErr(null);
    try {
      const body: Record<string, unknown> = { actor: 'user:admin' };
      if (action === 'reject' && rejectReason) {
        body.reason = rejectReason;
      }
      await apiFetch(
        `/v1/efos/change-requests/${encodeURIComponent(detailId)}/${action}`,
        { method: 'POST', body: JSON.stringify(body) },
      );
      showToast(`Change request ${action}${action.endsWith('e') ? 'd' : 'ed'}`);
      closeDetail();
      await load();
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : `${action} failed`);
    } finally {
      setActionBusy(false);
    }
  }

  // Allowed transitions
  function allowedActions(status: string): string[] {
    switch (status) {
      case 'proposed': return ['approve', 'reject', 'cancel'];
      case 'approved': return ['apply', 'reject', 'cancel'];
      default: return [];
    }
  }

  return (
    <div style={{ padding: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>EFOS Change Requests</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            Policy-gated change workflow. Propose, approve, apply — every step logged to the Ops Ledger.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={load} style={btn()} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button onClick={() => router.push('/admin/efos/recommendations')} style={btnPrimary()}>
            View Recommendations
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Select
          label="Status"
          value={statusFilter}
          onChange={(v) => setParam('status', v)}
          options={['proposed', 'approved', 'applied', 'rejected', 'cancelled']}
        />
      </div>

      {toast ? (
        <div style={{ marginTop: 14, padding: 10, borderRadius: 12, border: '1px solid #333', background: '#0f1a0f', fontSize: 12, fontWeight: 800 }}>
          {toast}
        </div>
      ) : null}
      {err ? <div style={errBox()}>{err}</div> : null}
      {loading && rows.length === 0 ? <div style={{ marginTop: 14, opacity: 0.8 }}>Loading...</div> : null}

      {/* Table */}
      <div style={{ marginTop: 14, border: '1px solid #1f1f1f', borderRadius: 14, overflow: 'hidden', background: '#0f0f0f' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', fontSize: 12, opacity: 0.85 }}>
              <th style={th()}>Status</th>
              <th style={th()}>Kind</th>
              <th style={th()}>Title</th>
              <th style={th()}>Proposed by</th>
              <th style={th()}>Rec</th>
              <th style={th()}>Proposed</th>
              <th style={th()}>Open</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.change_request_id}
                style={{
                  borderTop: '1px solid #1f1f1f',
                  background: highlight === r.change_request_id ? '#0f1a0f' : undefined,
                }}
              >
                <td style={td()}>
                  <CRStatusBadge status={r.status} />
                </td>
                <td style={td()}>
                  <span style={{ fontSize: 11, fontFamily: 'monospace', opacity: 0.8 }}>{r.kind}</span>
                </td>
                <td style={td()}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{r.title}</div>
                  <div style={{ fontSize: 11, opacity: 0.7, marginTop: 2 }}>
                    {r.rationale.length > 100 ? r.rationale.slice(0, 100) + '...' : r.rationale}
                  </div>
                </td>
                <td style={td()}>
                  <span style={{ fontSize: 11, opacity: 0.8 }}>{r.proposed_by}</span>
                </td>
                <td style={td()}>
                  {r.recommendation_id ? (
                    <span style={{ fontSize: 11, fontFamily: 'monospace', opacity: 0.8 }} title={r.recommendation_id}>
                      {r.recommendation_id.slice(0, 12)}...
                    </span>
                  ) : (
                    <span style={{ opacity: 0.5, fontSize: 11 }}>-</span>
                  )}
                </td>
                <td style={td()}>
                  <span style={{ fontSize: 11, opacity: 0.7 }}>{relTime(r.proposed_at)}</span>
                </td>
                <td style={td()}>
                  <button onClick={() => openDetail(r.change_request_id)} style={btnSmall()}>
                    Detail
                  </button>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 24, textAlign: 'center', opacity: 0.6, fontSize: 13 }}>
                  No change requests found for status "{statusFilter}".
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {/* Detail modal */}
      {detailId ? (
        <Modal title="Change Request Detail" onClose={closeDetail}>
          {detailLoading ? (
            <div style={{ opacity: 0.7 }}>Loading...</div>
          ) : detail ? (
            <div>
              {/* Header badges */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <CRStatusBadge status={detail.status} />
                <span style={{ padding: '2px 10px', borderRadius: 999, border: '1px solid #333', background: '#111', fontSize: 11, fontWeight: 700, fontFamily: 'monospace' }}>
                  {detail.kind}
                </span>
              </div>

              {/* Title + rationale */}
              <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>{detail.title}</div>
              <div style={{ fontSize: 13, opacity: 0.85, marginBottom: 12 }}>{detail.rationale}</div>

              {/* Fields grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                <Field k="CR ID" v={detail.change_request_id} mono />
                <Field k="Proposed Change Hash" v={detail.proposed_change_hash} mono />
                <Field k="Proposed By" v={detail.proposed_by} />
                {detail.approved_by && <Field k="Approved By" v={detail.approved_by} />}
                {detail.applied_by && <Field k="Applied By" v={detail.applied_by} />}
                <Field k="Proposed At" v={detail.proposed_at} mono />
                {detail.approved_at && <Field k="Approved At" v={detail.approved_at} mono />}
                {detail.applied_at && <Field k="Applied At" v={detail.applied_at} mono />}
                {detail.rejected_at && <Field k="Rejected At" v={detail.rejected_at} mono />}
                {detail.reject_reason && <Field k="Reject Reason" v={detail.reject_reason} />}
                {detail.recommendation_id && <Field k="Recommendation" v={detail.recommendation_id} mono />}
                {detail.policy_snapshot_version != null && (
                  <Field k="Policy Version" v={String(detail.policy_snapshot_version)} mono />
                )}
                {detail.policy_snapshot_hash && (
                  <Field k="Policy Hash" v={detail.policy_snapshot_hash} mono />
                )}
              </div>

              {/* Proposed change JSON */}
              <Collapsible title="Proposed Change (JSON)" defaultOpen>
                <pre style={pre()}>
                  {(() => {
                    try { return JSON.stringify(JSON.parse(detail.proposed_change_json), null, 2); }
                    catch { return detail.proposed_change_json; }
                  })()}
                </pre>
              </Collapsible>

              {/* Event log */}
              {events.length > 0 && (
                <Collapsible title={`Event Log (${events.length})`}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {events.map((ev) => (
                      <div key={ev.event_id} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, padding: 6, borderRadius: 8, background: '#0b0b0b', border: '1px solid #1f1f1f' }}>
                        <span style={{ fontWeight: 800, width: 80 }}>{ev.kind}</span>
                        <span style={{ opacity: 0.7 }}>{ev.actor}</span>
                        <span style={{ fontFamily: 'monospace', opacity: 0.6, marginLeft: 'auto' }}>{ev.created_at}</span>
                      </div>
                    ))}
                  </div>
                </Collapsible>
              )}

              {/* Actions */}
              {allowedActions(detail.status).length > 0 && (
                <div style={{ marginTop: 14, borderTop: '1px solid #1f1f1f', paddingTop: 14 }}>
                  {detail.status === 'proposed' && (
                    <div style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>Reject reason (optional)</div>
                      <input
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Reason for rejection..."
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff', fontFamily: 'monospace', fontSize: 12 }}
                      />
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {allowedActions(detail.status).includes('approve') && (
                      <button onClick={() => doAction('approve')} disabled={actionBusy} style={btnPrimary()}>
                        {actionBusy ? '...' : 'Approve'}
                      </button>
                    )}
                    {allowedActions(detail.status).includes('apply') && (
                      <button onClick={() => doAction('apply')} disabled={actionBusy} style={btnPrimary()}>
                        {actionBusy ? '...' : 'Apply'}
                      </button>
                    )}
                    {allowedActions(detail.status).includes('reject') && (
                      <button onClick={() => doAction('reject')} disabled={actionBusy} style={btn()}>
                        {actionBusy ? '...' : 'Reject'}
                      </button>
                    )}
                    {allowedActions(detail.status).includes('cancel') && (
                      <button onClick={() => doAction('cancel')} disabled={actionBusy} style={btn()}>
                        {actionBusy ? '...' : 'Cancel'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div style={{ opacity: 0.7 }}>Change request not found.</div>
          )}
        </Modal>
      ) : null}
    </div>
  );
}

// ── Shell with Suspense ─────────────────────────────────────────

export default function EfosChangeRequestsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24, opacity: 0.7 }}>Loading...</div>}>
      <ChangeRequestsInner />
    </Suspense>
  );
}

// ── Sub-components ──────────────────────────────────────────────

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div style={overlay()} onMouseDown={onClose}>
      <div style={modal()} onMouseDown={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ fontWeight: 900 }}>{title}</div>
          <button onClick={onClose} style={btnSmall()}>X</button>
        </div>
        <div style={{ marginTop: 12 }}>{children}</div>
      </div>
    </div>
  );
}

function Field({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div style={{ border: '1px solid #1f1f1f', borderRadius: 12, padding: 10, background: '#0b0b0b' }}>
      <div style={{ fontSize: 11, opacity: 0.65, textTransform: 'uppercase' as const, letterSpacing: 0.5 }}>{k}</div>
      <div style={{ marginTop: 3, fontSize: 12, fontFamily: mono ? 'monospace' : 'inherit', wordBreak: 'break-all' as const }}>{v}</div>
    </div>
  );
}

function Collapsible({ title, defaultOpen, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div style={{ marginBottom: 12 }}>
      <button
        onClick={() => setOpen(!open)}
        style={{ ...btnSmall(), width: '100%', textAlign: 'left' as const, display: 'flex', justifyContent: 'space-between' }}
      >
        <span>{title}</span>
        <span>{open ? '\u25B2' : '\u25BC'}</span>
      </button>
      {open && <div style={{ marginTop: 6 }}>{children}</div>}
    </div>
  );
}

function CRStatusBadge({ status }: { status: string }) {
  const bg = status === 'applied' ? '#0f1a0f'
    : status === 'approved' ? '#0f1a0f'
    : status === 'rejected' || status === 'cancelled' ? '#2a0f0f'
    : '#1a1a0f';
  return (
    <span style={{ padding: '2px 10px', borderRadius: 999, border: '1px solid #333', background: bg, fontSize: 11, fontWeight: 800 }}>
      {status}
    </span>
  );
}

function Select({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: string) => void; options: string[];
}) {
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, opacity: 0.9 }}>
      <span style={{ opacity: 0.75 }}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ padding: '6px 10px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff' }}
      >
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

// ── Helpers ──────────────────────────────────────────────────────

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return `${Math.round(diff / 1000)}s ago`;
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${(diff / 3_600_000).toFixed(1)}h ago`;
  return `${Math.round(diff / 86_400_000)}d ago`;
}

// ── Style helpers ───────────────────────────────────────────────

function btn() {
  return { padding: '8px 12px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff', cursor: 'pointer' } as const;
}
function btnPrimary() {
  return { padding: '8px 12px', borderRadius: 10, border: '1px solid #333', background: '#1a1a1a', color: '#fff', cursor: 'pointer', fontWeight: 900 } as const;
}
function btnSmall() {
  return { padding: '6px 10px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff', cursor: 'pointer', fontSize: 12 } as const;
}
function th() { return { padding: 10, borderBottom: '1px solid #1f1f1f' } as const; }
function td() { return { padding: 10, verticalAlign: 'top' as const } as const; }
function errBox() { return { marginTop: 14, padding: 12, borderRadius: 12, border: '1px solid #333', background: '#1a0f0f' } as const; }
function pre() {
  return { margin: 0, padding: 12, borderRadius: 12, border: '1px solid #1f1f1f', background: '#0b0b0b', color: '#fff', fontSize: 12, overflowX: 'auto' as const };
}
function overlay() {
  return { position: 'fixed' as const, inset: 0, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 50 };
}
function modal() {
  return { width: 'min(980px, 100%)', maxHeight: '85vh', overflow: 'auto' as const, borderRadius: 16, border: '1px solid #2a2a2a', background: '#0f0f0f', padding: 14 };
}
