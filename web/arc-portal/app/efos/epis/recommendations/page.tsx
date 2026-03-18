'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '../../../../lib/api';

// ── Types ────────────────────────────────────────────────────────

type RecType = 'color' | 'transport' | 'screening' | 'maintenance' | 'workflow' | 'incident';
type RecRisk = 'low' | 'medium' | 'high' | 'critical';
type RecStatus = 'pending' | 'acknowledged' | 'approved' | 'applied' | 'dismissed' | 'expired';

interface Recommendation {
  recommendation_id: string;
  type: RecType;
  category: string;
  title: string;
  summary: string;
  confidence: number;
  risk_level: RecRisk;
  proposed_change: Record<string, unknown> | null;
  status: RecStatus;
  required_approver_role: string;
  evidence_refs: Array<{ type: string; id: string; label: string }> | null;
  ref_type: string | null;
  ref_id: string | null;
  source_model: string;
  source_version: string | null;
  reasoning: string | null;
  operator_notes: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  ops_ledger_seq: number | null;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
}

interface EpisStats {
  total: number;
  by_status: Record<string, number>;
  by_type: Record<string, number>;
  by_risk: Record<string, number>;
  avg_confidence: number;
}

// ── Inner page (useSearchParams requires Suspense) ───────────────

function EpisRecommendationsInner() {
  const sp = useSearchParams();
  const router = useRouter();

  const statusFilter = sp.get('status') ?? '';
  const typeFilter = sp.get('type') ?? '';

  const [rows, setRows] = useState<Recommendation[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [stats, setStats] = useState<EpisStats | null>(null);
  const [page, setPage] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<Recommendation | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [notes, setNotes] = useState('');

  const limit = 30;

  function setParam(k: string, v: string) {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set(k, v);
    else u.searchParams.delete(k);
    router.push(u.pathname + '?' + u.searchParams.toString());
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  }

  // ── Load list ─────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const qs = new URLSearchParams();
      qs.set('limit', String(limit));
      qs.set('offset', String(page * limit));
      if (statusFilter) qs.set('status', statusFilter);
      if (typeFilter) qs.set('type', typeFilter);

      const data = await apiFetch<{
        recommendations: Recommendation[];
        total: number;
      }>(`/v1/efos/epis/recommendations?${qs}`);
      setRows(data.recommendations ?? []);
      setTotal(data.total ?? 0);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, typeFilter]);

  // ── Load stats ────────────────────────────────────────────────
  const loadStats = useCallback(async () => {
    try {
      const data = await apiFetch<{ stats: EpisStats }>(
        '/v1/efos/epis/recommendations/stats',
      );
      setStats(data.stats ?? null);
    } catch {
      // non-critical
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadStats(); }, [loadStats]);

  // Auto-refresh every 15s
  useEffect(() => {
    const t = setInterval(() => { load(); loadStats(); }, 15_000);
    return () => clearInterval(t);
  }, [load, loadStats]);

  // ── Load detail ───────────────────────────────────────────────
  async function openDetail(id: string) {
    setDetailId(id);
    setDetailLoading(true);
    setDetail(null);
    setNotes('');
    try {
      const data = await apiFetch<{ recommendation: Recommendation }>(
        `/v1/efos/epis/recommendations/${encodeURIComponent(id)}`,
      );
      setDetail(data.recommendation ?? null);
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : 'Failed to load detail');
    } finally {
      setDetailLoading(false);
    }
  }

  function closeDetail() {
    if (actionBusy) return;
    setDetailId(null);
    setDetail(null);
  }

  // ── Resolve action ────────────────────────────────────────────
  async function doResolve(action: string) {
    if (!detailId) return;
    setActionBusy(true);
    try {
      await apiFetch(`/v1/efos/epis/recommendations/${encodeURIComponent(detailId)}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          operator_notes: notes || undefined,
          resolved_by: 'admin',
        }),
      });
      showToast(`Recommendation ${action}d`);
      closeDetail();
      await load();
      await loadStats();
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : 'Action failed');
    } finally {
      setActionBusy(false);
    }
  }

  // ── Expire stale ──────────────────────────────────────────────
  async function doExpire() {
    try {
      const data = await apiFetch<{ expired_count: number }>(
        '/v1/efos/epis/recommendations/expire',
        { method: 'POST' },
      );
      showToast(`Expired ${data.expired_count} stale recommendations`);
      await load();
      await loadStats();
    } catch (e: unknown) {
      setErr(e instanceof ApiError ? e.message : 'Expire sweep failed');
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / limit));

  // ── Allowed actions based on current status ───────────────────
  function allowedActions(status: RecStatus): string[] {
    switch (status) {
      case 'pending': return ['acknowledge', 'approve', 'dismiss'];
      case 'acknowledged': return ['approve', 'dismiss'];
      case 'approved': return ['apply', 'dismiss'];
      default: return [];
    }
  }

  return (
    <div style={{ padding: 24 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontWeight: 900, fontSize: 18 }}>EPIS Recommendations</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            AI-generated advisory recommendations — review, approve, or dismiss.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={() => { load(); loadStats(); }} style={btn()} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button onClick={doExpire} style={btnSmall()}>Expire stale</button>
        </div>
      </div>

      {/* Stats row */}
      {stats && (
        <div style={{ marginTop: 14, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
          <StatCard label="Total" value={String(stats.total)} />
          <StatCard label="Pending" value={String(stats.by_status.pending ?? 0)} highlight="warn" />
          <StatCard label="Acknowledged" value={String(stats.by_status.acknowledged ?? 0)} />
          <StatCard label="Approved" value={String(stats.by_status.approved ?? 0)} highlight="good" />
          <StatCard label="Applied" value={String(stats.by_status.applied ?? 0)} highlight="good" />
          <StatCard label="Dismissed" value={String(stats.by_status.dismissed ?? 0)} />
          <StatCard label="Expired" value={String(stats.by_status.expired ?? 0)} />
          <StatCard label="Avg Confidence" value={`${(stats.avg_confidence * 100).toFixed(0)}%`} />
        </div>
      )}

      {/* Filters */}
      <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Select
          label="Status"
          value={statusFilter}
          onChange={(v) => { setParam('status', v); setPage(0); }}
          options={['', 'pending', 'acknowledged', 'approved', 'applied', 'dismissed', 'expired']}
          labels={['All', 'Pending', 'Acknowledged', 'Approved', 'Applied', 'Dismissed', 'Expired']}
        />
        <Select
          label="Type"
          value={typeFilter}
          onChange={(v) => { setParam('type', v); setPage(0); }}
          options={['', 'color', 'transport', 'screening', 'maintenance', 'workflow', 'incident']}
          labels={['All', 'Color', 'Transport', 'Screening', 'Maintenance', 'Workflow', 'Incident']}
        />
        {/* Risk breakdown chips */}
        {stats && (
          <div style={{ display: 'flex', gap: 6, marginLeft: 10 }}>
            {(['critical', 'high', 'medium', 'low'] as const).map((r) => {
              const count = stats.by_risk[r] ?? 0;
              if (count === 0) return null;
              return (
                <RiskBadge key={r} risk={r}>
                  {r}: {count}
                </RiskBadge>
              );
            })}
          </div>
        )}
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
              <th style={th()}>Risk</th>
              <th style={th()}>Type</th>
              <th style={th()}>Title</th>
              <th style={th()}>Confidence</th>
              <th style={th()}>Status</th>
              <th style={th()}>Ref</th>
              <th style={th()}>Created</th>
              <th style={th()}>Open</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.recommendation_id} style={{ borderTop: '1px solid #1f1f1f' }}>
                <td style={td()}>
                  <RiskBadge risk={r.risk_level}>{r.risk_level}</RiskBadge>
                </td>
                <td style={td()}>
                  <TypeBadge type={r.type} />
                </td>
                <td style={td()}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{r.title}</div>
                  <div style={{ fontSize: 11, opacity: 0.7, marginTop: 2 }}>
                    {r.summary.length > 120 ? r.summary.slice(0, 120) + '...' : r.summary}
                  </div>
                </td>
                <td style={td()}>
                  <ConfidenceBar value={r.confidence} />
                </td>
                <td style={td()}>
                  <StatusBadge status={r.status} />
                </td>
                <td style={td()}>
                  {r.ref_type && r.ref_id ? (
                    <span style={{ fontFamily: 'monospace', fontSize: 11, opacity: 0.8 }}>
                      {r.ref_type}:{r.ref_id.length > 12 ? r.ref_id.slice(0, 8) + '...' : r.ref_id}
                    </span>
                  ) : (
                    <span style={{ opacity: 0.5, fontSize: 11 }}>-</span>
                  )}
                </td>
                <td style={td()}>
                  <span style={{ fontSize: 11, opacity: 0.7 }}>{relTime(r.created_at)}</span>
                </td>
                <td style={td()}>
                  <button onClick={() => openDetail(r.recommendation_id)} style={linkBtnStyle()}>
                    Detail
                  </button>
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ padding: 24, textAlign: 'center', opacity: 0.6, fontSize: 13 }}>
                  No recommendations found.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, opacity: 0.8 }}>
          <span>Page {page + 1} of {totalPages} ({total} total)</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setPage(Math.max(0, page - 1))} disabled={page === 0} style={btnSmall()}>
              Prev
            </button>
            <button onClick={() => setPage(Math.min(totalPages - 1, page + 1))} disabled={page >= totalPages - 1} style={btnSmall()}>
              Next
            </button>
          </div>
        </div>
      )}

      {/* Detail modal */}
      {detailId ? (
        <Modal title="Recommendation Detail" onClose={closeDetail}>
          {detailLoading ? (
            <div style={{ opacity: 0.7 }}>Loading...</div>
          ) : detail ? (
            <div>
              {/* Header badges */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <RiskBadge risk={detail.risk_level}>{detail.risk_level}</RiskBadge>
                <TypeBadge type={detail.type} />
                <StatusBadge status={detail.status} />
                <ConfidenceBar value={detail.confidence} />
              </div>

              {/* Title + summary */}
              <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>{detail.title}</div>
              <div style={{ fontSize: 13, opacity: 0.85, marginBottom: 12 }}>{detail.summary}</div>

              {/* Fields grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                <Field k="ID" v={detail.recommendation_id} mono />
                <Field k="Category" v={detail.category} />
                <Field k="Source" v={`${detail.source_model}${detail.source_version ? ` v${detail.source_version}` : ''}`} />
                <Field k="Approver Role" v={detail.required_approver_role} />
                {detail.ref_type && detail.ref_id && (
                  <Field k="Reference" v={`${detail.ref_type}:${detail.ref_id}`} mono />
                )}
                {detail.ops_ledger_seq != null && (
                  <Field k="Ops Ledger Seq" v={String(detail.ops_ledger_seq)} mono />
                )}
                <Field k="Created" v={detail.created_at} mono />
                {detail.expires_at && <Field k="Expires" v={detail.expires_at} mono />}
                {detail.resolved_at && <Field k="Resolved" v={detail.resolved_at} mono />}
                {detail.resolved_by && <Field k="Resolved by" v={detail.resolved_by} />}
              </div>

              {/* Reasoning */}
              {detail.reasoning && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>Reasoning</div>
                  <div style={{ padding: 12, borderRadius: 12, border: '1px solid #1f1f1f', background: '#0b0b0b', fontSize: 13, lineHeight: 1.5 }}>
                    {detail.reasoning}
                  </div>
                </div>
              )}

              {/* Proposed change */}
              {detail.proposed_change && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>Proposed Change</div>
                  <pre style={pre()}>{JSON.stringify(detail.proposed_change, null, 2)}</pre>
                </div>
              )}

              {/* Evidence refs */}
              {detail.evidence_refs && detail.evidence_refs.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>Evidence</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {detail.evidence_refs.map((e, i) => (
                      <span key={i} style={{ padding: '4px 10px', borderRadius: 10, border: '1px solid #333', background: '#111', fontSize: 11, fontFamily: 'monospace' }}>
                        {e.type}:{e.id} — {e.label}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Operator notes (if resolved) */}
              {detail.operator_notes && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 4 }}>Operator Notes</div>
                  <div style={{ padding: 10, borderRadius: 12, border: '1px solid #1f1f1f', background: '#0b0b0b', fontSize: 12 }}>
                    {detail.operator_notes}
                  </div>
                </div>
              )}

              {/* Actions */}
              {allowedActions(detail.status).length > 0 && (
                <div style={{ marginTop: 14, borderTop: '1px solid #1f1f1f', paddingTop: 14 }}>
                  <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>Notes (optional)</div>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Operator notes..."
                    style={{
                      width: '100%',
                      padding: 10,
                      borderRadius: 10,
                      border: '1px solid #333',
                      background: '#111',
                      color: '#fff',
                      fontFamily: 'monospace',
                      fontSize: 12,
                      minHeight: 60,
                      resize: 'vertical' as const,
                    }}
                  />
                  <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {allowedActions(detail.status).map((a) => (
                      <button
                        key={a}
                        onClick={() => doResolve(a)}
                        disabled={actionBusy}
                        style={a === 'dismiss' ? btn() : btnPrimary()}
                      >
                        {actionBusy ? '...' : actionLabel(a)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div style={{ opacity: 0.7 }}>Recommendation not found.</div>
          )}
        </Modal>
      ) : null}
    </div>
  );
}

// ── Shell with Suspense ─────────────────────────────────────────

export default function EpisRecommendationsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24, opacity: 0.7 }}>Loading...</div>}>
      <EpisRecommendationsInner />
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
          <button onClick={onClose} style={btnSmall()}>✕</button>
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

function StatCard({ label, value, highlight }: { label: string; value: string; highlight?: 'good' | 'warn' }) {
  const bg = highlight === 'good' ? '#0f1a0f' : highlight === 'warn' ? '#1a1a0f' : '#0f0f0f';
  return (
    <div style={{ border: '1px solid #1f1f1f', borderRadius: 12, padding: 12, background: bg }}>
      <div style={{ fontSize: 11, opacity: 0.65, textTransform: 'uppercase' as const, letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 900, fontFamily: 'monospace', marginTop: 2 }}>{value}</div>
    </div>
  );
}

function RiskBadge({ risk, children }: { risk: RecRisk; children: React.ReactNode }) {
  const colors: Record<string, string> = {
    critical: '#2a0f0f',
    high: '#2a1a0f',
    medium: '#1a1a0f',
    low: '#0f1a0f',
  };
  const borders: Record<string, string> = {
    critical: '#550000',
    high: '#553300',
    medium: '#555500',
    low: '#005500',
  };
  return (
    <span style={{
      padding: '2px 10px',
      borderRadius: 999,
      border: `1px solid ${borders[risk] ?? '#333'}`,
      background: colors[risk] ?? '#111',
      fontSize: 11,
      fontWeight: 800,
      textTransform: 'uppercase' as const,
    }}>
      {children}
    </span>
  );
}

function TypeBadge({ type }: { type: RecType }) {
  const icons: Record<string, string> = {
    color: '\uD83C\uDFA8',
    transport: '\uD83D\uDE9A',
    screening: '\uD83D\uDD0D',
    maintenance: '\uD83D\uDD27',
    workflow: '\u26A1',
    incident: '\uD83D\uDEA8',
  };
  return (
    <span style={{
      padding: '2px 10px',
      borderRadius: 999,
      border: '1px solid #333',
      background: '#111',
      fontSize: 11,
      fontWeight: 700,
    }}>
      {icons[type] ?? ''} {type}
    </span>
  );
}

function StatusBadge({ status }: { status: RecStatus }) {
  const tone = status === 'applied' || status === 'approved'
    ? 'good'
    : status === 'dismissed' || status === 'expired'
      ? 'neutral'
      : status === 'pending'
        ? 'warn'
        : 'neutral';
  const bg = tone === 'good' ? '#0f1a0f' : tone === 'warn' ? '#1a1a0f' : '#111';
  return (
    <span style={{
      padding: '2px 10px',
      borderRadius: 999,
      border: '1px solid #333',
      background: bg,
      fontSize: 11,
      fontWeight: 800,
    }}>
      {status}
    </span>
  );
}

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const color = pct >= 80 ? '#22aa44' : pct >= 60 ? '#aaaa22' : pct >= 40 ? '#aa8822' : '#aa2222';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ width: 48, height: 6, borderRadius: 3, background: '#1f1f1f', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3 }} />
      </div>
      <span style={{ fontSize: 11, fontFamily: 'monospace', fontWeight: 700 }}>{pct}%</span>
    </div>
  );
}

function Select({ label, value, onChange, options, labels }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  labels?: string[];
}) {
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, opacity: 0.9 }}>
      <span style={{ opacity: 0.75 }}>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ padding: '6px 10px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff' }}
      >
        {options.map((o, i) => (
          <option key={o} value={o}>{labels?.[i] ?? o}</option>
        ))}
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

function actionLabel(action: string): string {
  switch (action) {
    case 'acknowledge': return 'Acknowledge';
    case 'approve': return 'Approve';
    case 'apply': return 'Apply';
    case 'dismiss': return 'Dismiss';
    default: return action;
  }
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
function linkBtnStyle() {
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
