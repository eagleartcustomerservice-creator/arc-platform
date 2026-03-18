'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../../../lib/api';

// ── Types ─────────────────────────────────────────────────────────────────────

interface CpcRow {
  cpc_id: string;
  name: string;
  description: string | null;
  status: 'staged' | 'approved' | 'archived';
  cpc_sha256: string;
  source_profile_sha256: string;
  device_profile_sha256: string;
  device_link_profile_sha256: string | null;
  channelset_id: string;
  channelset_sha256: string | null;
  screening_preset_id: string;
  screening_preset_sha256: string;
  intent: string;
  bpc: number;
  adaptation: string;
  transport_profile_id: string | null;
  approved_at: string | null;
  approved_by: string | null;
  approval_attestation_id: string | null;
  created_at: string;
  updated_at: string;
}

interface CpcDetail extends CpcRow {
  functional_payload: Record<string, unknown> | null;
  events: Array<{
    event_id: string;
    event_type: string;
    actor_id: string;
    created_at: string;
    payload: Record<string, unknown>;
  }>;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function relTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

function shortHash(h: string | null | undefined): string {
  if (!h) return '—';
  return `${h.slice(0, 8)}…${h.slice(-4)}`;
}

const BADGE: Record<string, { bg: string; fg: string }> = {
  staged:   { bg: '#1a2a3a', fg: '#60a5fa' },
  approved: { bg: '#1a2e1a', fg: '#4ade80' },
  archived: { bg: '#2a1a1a', fg: '#f87171' },
};

function StatusBadge({ status }: { status: string }) {
  const s = BADGE[status] ?? { bg: '#1a1a1a', fg: '#aaa' };
  return (
    <span style={{ padding: '2px 10px', borderRadius: 12, fontSize: 11, fontWeight: 700, background: s.bg, color: s.fg }}>
      {status}
    </span>
  );
}

function selectS(): React.CSSProperties {
  return {
    background: '#111', border: '1px solid #333', color: '#fff',
    borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer',
  };
}

function btnS(color = '#3b82f6'): React.CSSProperties {
  return {
    background: color, border: 'none', color: '#fff', padding: '5px 14px',
    borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: 'pointer',
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ColorPipelinesPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [rows, setRows]                   = useState<CpcRow[]>([]);
  const [busy, setBusy]                   = useState(false);
  const [toast, setToast]                 = useState('');
  const [detail, setDetail]               = useState<CpcDetail | null>(null);
  const [detailBusy, setDetailBusy]       = useState(false);
  const [approvingId, setApprovingId]     = useState<string | null>(null);
  const [approveNote, setApproveNote]     = useState('');

  // ── Data load ───────────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const data = await apiFetch<{ ok: boolean; pipelines: CpcRow[] }>(
        `/v1/efos/color/pipelines${qs}`,
      );
      setRows(data.pipelines ?? []);
    } catch (e: any) {
      setToast(`Load failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // ── Actions ─────────────────────────────────────────────────────────────────

  async function openDetail(cpc_id: string) {
    setDetail(null);
    setDetailBusy(true);
    try {
      const data = await apiFetch<{ ok: boolean; pipeline: CpcDetail }>(
        `/v1/efos/color/pipelines/${cpc_id}`,
      );
      setDetail(data.pipeline);
    } catch (e: any) {
      setToast(`Detail load failed: ${e.message}`);
    } finally {
      setDetailBusy(false);
    }
  }

  async function doApprove(cpc_id: string) {
    try {
      await apiFetch(`/v1/efos/color/pipelines/${cpc_id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ note: approveNote || undefined }),
        headers: { 'Content-Type': 'application/json' },
      });
      setToast('✅ CPC approved');
      setApprovingId(null);
      setApproveNote('');
      load();
    } catch (e: any) {
      setToast(`Approve failed: ${e.message}`);
    }
  }

  async function doArchive(cpc_id: string) {
    if (!confirm('Archive this Color Pipeline Config? It will no longer be selectable for new jobs.')) return;
    try {
      await apiFetch(`/v1/efos/color/pipelines/${cpc_id}/archive`, {
        method: 'POST',
        body: JSON.stringify({}),
        headers: { 'Content-Type': 'application/json' },
      });
      setToast('CPC archived');
      load();
    } catch (e: any) {
      setToast(`Archive failed: ${e.message}`);
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div style={{ padding: 24, maxWidth: 1600, margin: '0 auto' }}>

      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', top: 16, right: 16, zIndex: 200,
          padding: '10px 18px', background: '#1a1a1a',
          border: '1px solid #333', borderRadius: 10, fontSize: 13, fontWeight: 700,
        }}>
          {toast}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 900 }}>🎨 Color Pipelines</div>
          <div style={{ opacity: 0.6, fontSize: 12, marginTop: 2 }}>
            Operator-grade CPC registry — one approved pipeline per job. Hash-governed, immutable once approved.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={selectS()}>
            <option value="">All statuses</option>
            <option value="staged">Staged</option>
            <option value="approved">Approved</option>
            <option value="archived">Archived</option>
          </select>
          <button onClick={load} style={btnS('#555')} disabled={busy}>
            {busy ? 'Loading…' : '↻ Refresh'}
          </button>
        </div>
      </div>

      {/* Table */}
      <div style={{ overflowX: 'auto', borderRadius: 12, border: '1px solid #1e1e1e' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #1e1e1e', background: '#0c0c0c' }}>
              {['Name', 'Status', 'Intent / BPC / Adapt', 'Channelset', 'Screening ID', 'CPC SHA256 ⊕', 'Approved by', 'Created', 'Actions'].map(h => (
                <th key={h} style={{ textAlign: 'left', padding: '10px 14px', fontWeight: 700, opacity: 0.7, fontSize: 11, whiteSpace: 'nowrap' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && !busy && (
              <tr>
                <td colSpan={9} style={{ padding: 40, textAlign: 'center', opacity: 0.35 }}>
                  No Color Pipeline Configs found.
                </td>
              </tr>
            )}
            {busy && rows.length === 0 && (
              <tr>
                <td colSpan={9} style={{ padding: 40, textAlign: 'center', opacity: 0.4 }}>Loading…</td>
              </tr>
            )}
            {rows.map(r => (
              <tr key={r.cpc_id} style={{ borderBottom: '1px solid #141414' }}>
                {/* Name */}
                <td style={{ padding: '10px 14px', maxWidth: 200 }}>
                  <div style={{ fontWeight: 700 }}>{r.name}</div>
                  {r.description && (
                    <div style={{ opacity: 0.5, fontSize: 11, marginTop: 2 }}>{r.description}</div>
                  )}
                  <div style={{ fontFamily: 'monospace', fontSize: 10, opacity: 0.35, marginTop: 2 }}>{r.cpc_id}</div>
                </td>

                {/* Status */}
                <td style={{ padding: '10px 14px' }}>
                  <StatusBadge status={r.status} />
                </td>

                {/* Intent / BPC / Adaptation */}
                <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontSize: 11 }}>
                  <div>{r.intent}</div>
                  <div style={{ opacity: 0.5 }}>BPC={r.bpc} · {r.adaptation}</div>
                </td>

                {/* Channelset */}
                <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontSize: 11 }}>
                  <span title={r.channelset_id} style={{ cursor: 'help', borderBottom: '1px dotted #444' }}>
                    {shortHash(r.channelset_id)}
                  </span>
                </td>

                {/* Screening ID */}
                <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontSize: 11 }}>
                  <span title={r.screening_preset_id} style={{ cursor: 'help' }}>
                    {shortHash(r.screening_preset_id)}
                  </span>
                </td>

                {/* CPC SHA256 — click to copy */}
                <td style={{ padding: '10px 14px', fontFamily: 'monospace', fontSize: 11 }}>
                  <span
                    title={`Click to copy: ${r.cpc_sha256}`}
                    style={{ cursor: 'pointer', borderBottom: '1px dotted #555' }}
                    onClick={() => {
                      navigator.clipboard.writeText(r.cpc_sha256).catch(() => {});
                      setToast('SHA256 copied to clipboard');
                    }}
                  >
                    {shortHash(r.cpc_sha256)}
                  </span>
                </td>

                {/* Approved by */}
                <td style={{ padding: '10px 14px', fontSize: 11 }}>
                  {r.approved_by ? (
                    <>
                      <div style={{ fontWeight: 600 }}>{r.approved_by}</div>
                      <div style={{ opacity: 0.5 }}>{relTime(r.approved_at!)}</div>
                      {r.approval_attestation_id && (
                        <div style={{ opacity: 0.35, fontSize: 10, fontFamily: 'monospace' }}>
                          attest:{shortHash(r.approval_attestation_id)}
                        </div>
                      )}
                    </>
                  ) : (
                    <span style={{ opacity: 0.3 }}>—</span>
                  )}
                </td>

                {/* Created */}
                <td style={{ padding: '10px 14px', fontSize: 11, opacity: 0.55 }}>
                  {relTime(r.created_at)}
                </td>

                {/* Actions */}
                <td style={{ padding: '10px 14px' }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button onClick={() => openDetail(r.cpc_id)} style={btnS('#333')}>
                      Detail
                    </button>

                    {r.status === 'staged' && (
                      approvingId === r.cpc_id ? (
                        <>
                          <input
                            value={approveNote}
                            onChange={e => setApproveNote(e.target.value)}
                            placeholder="Note (optional)"
                            style={{
                              fontSize: 11, padding: '4px 8px', borderRadius: 6,
                              border: '1px solid #333', background: '#111', color: '#fff', width: 140,
                            }}
                          />
                          <button onClick={() => doApprove(r.cpc_id)} style={btnS('#16a34a')}>
                            ✓ Confirm
                          </button>
                          <button onClick={() => { setApprovingId(null); setApproveNote(''); }} style={btnS('#555')}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button onClick={() => setApprovingId(r.cpc_id)} style={btnS('#16a34a')}>
                          Approve
                        </button>
                      )
                    )}

                    {r.status !== 'archived' && (
                      <button onClick={() => doArchive(r.cpc_id)} style={btnS('#7f1d1d')}>
                        Archive
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Detail Modal */}
      {(detailBusy || detail) && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={() => { if (!detailBusy) setDetail(null); }}
        >
          <div
            style={{
              background: '#0f0f0f', border: '1px solid #2a2a2a', borderRadius: 14,
              padding: 28, maxWidth: 920, width: '95vw', maxHeight: '88vh', overflowY: 'auto',
            }}
            onClick={e => e.stopPropagation()}
          >
            {detailBusy && <div style={{ textAlign: 'center', padding: 48, opacity: 0.5 }}>Loading…</div>}

            {detail && !detailBusy && (
              <>
                {/* Modal header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 22 }}>
                  <div>
                    <div style={{ fontSize: 17, fontWeight: 900 }}>{detail.name}</div>
                    {detail.description && <div style={{ opacity: 0.55, fontSize: 12, marginTop: 2 }}>{detail.description}</div>}
                    <div style={{ fontFamily: 'monospace', fontSize: 11, opacity: 0.4, marginTop: 4 }}>{detail.cpc_id}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <StatusBadge status={detail.status} />
                    <button onClick={() => setDetail(null)} style={btnS('#444')}>✕ Close</button>
                  </div>
                </div>

                {/* Governance grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20 }}>
                  {[
                    ['CPC SHA256',        detail.cpc_sha256],
                    ['Source Profile',    shortHash(detail.source_profile_sha256)],
                    ['Device Profile',    shortHash(detail.device_profile_sha256)],
                    ['Device Link',       detail.device_link_profile_sha256 ? shortHash(detail.device_link_profile_sha256) : '(not set)'],
                    ['Channelset ID',     shortHash(detail.channelset_id)],
                    ['Screening Preset',  shortHash(detail.screening_preset_id)],
                    ['Screening SHA256',  shortHash(detail.screening_preset_sha256)],
                    ['Transport Profile', detail.transport_profile_id ?? '—'],
                    ['Approved by',       detail.approved_by ?? '—'],
                    ['Approved at',       detail.approved_at ? relTime(detail.approved_at) : '—'],
                    ['Attestation ID',    detail.approval_attestation_id ? shortHash(detail.approval_attestation_id) : '—'],
                    ['Intent / BPC',      `${detail.intent} / BPC=${detail.bpc} / ${detail.adaptation}`],
                  ].map(([label, value]) => (
                    <div key={label} style={{ background: '#141414', borderRadius: 8, padding: '10px 14px' }}>
                      <div style={{ opacity: 0.45, fontSize: 10, fontWeight: 700, textTransform: 'uppercase', marginBottom: 4 }}>{label}</div>
                      <div style={{ fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>{value}</div>
                    </div>
                  ))}
                </div>

                {/* Functional payload */}
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontWeight: 700, fontSize: 11, marginBottom: 8, opacity: 0.5, textTransform: 'uppercase', letterSpacing: 1 }}>
                    Functional Payload (sha256 hash source — name/description excluded)
                  </div>
                  <pre style={{
                    background: '#111', border: '1px solid #222', borderRadius: 8,
                    padding: 14, fontSize: 11, overflowX: 'auto', maxHeight: 320, overflowY: 'auto',
                    margin: 0,
                  }}>
                    {detail.functional_payload
                      ? JSON.stringify(detail.functional_payload, null, 2)
                      : '(functional_payload not available)'}
                  </pre>
                </div>

                {/* Events */}
                {detail.events?.length > 0 && (
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 11, marginBottom: 8, opacity: 0.5, textTransform: 'uppercase', letterSpacing: 1 }}>
                      Governance Events
                    </div>
                    {detail.events.map(ev => (
                      <div key={ev.event_id} style={{ background: '#141414', borderRadius: 8, padding: '10px 14px', marginBottom: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                          <span style={{ fontWeight: 700, fontSize: 12 }}>{ev.event_type}</span>
                          <span style={{ opacity: 0.5, fontSize: 11 }}>
                            {ev.actor_id} · {relTime(ev.created_at)}
                          </span>
                        </div>
                        <pre style={{ fontSize: 11, opacity: 0.65, margin: 0, overflowX: 'auto' }}>
                          {JSON.stringify(ev.payload, null, 2)}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
