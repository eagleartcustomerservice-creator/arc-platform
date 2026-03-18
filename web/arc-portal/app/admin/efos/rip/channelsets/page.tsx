'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../../../lib/api';

// ── Types ────────────────────────────────────────────────────────

interface ChannelSetRow {
  channelset_id:           string;
  status:                  'staged' | 'approved' | 'archived';
  name:                    string;
  printer_family:          string;
  ink_set:                 string;
  channelset_sha256:       string;
  channelset_json:         { ordered_channels?: string[]; rules?: any } | null;
  approved_at:             string | null;
  approved_by:             string | null;
  approval_attestation_id: string | null;
  approval_note:           string | null;
  created_at:              string;
  updated_at:              string;
}

// ── Helpers ──────────────────────────────────────────────────────

function relTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000)        return 'just now';
  if (ms < 3_600_000)     return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000)    return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

function shortHash(h: string): string {
  return `${h.slice(0, 8)}…${h.slice(-4)}`;
}

// ── Page Component ───────────────────────────────────────────────

export default function ChannelSetsPage() {
  const [statusFilter, setStatusFilter]   = useState('');          // '' = staged+approved
  const [familyFilter, setFamilyFilter]   = useState('');
  const [rows,         setRows]           = useState<ChannelSetRow[]>([]);
  const [busy,         setBusy]           = useState(false);
  const [toast,        setToast]          = useState('');
  const [detail,       setDetail]         = useState<ChannelSetRow | null>(null);
  const [approveNote,  setApproveNote]    = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setBusy(true);
    try {
      let qs = '';
      if (statusFilter) qs += `status=${encodeURIComponent(statusFilter)}&`;
      if (familyFilter) qs += `printer_family=${encodeURIComponent(familyFilter)}&`;

      const data = await apiFetch<{ ok: boolean; rows: ChannelSetRow[] }>(
        `/v1/efos/rip/channelsets${qs ? `?${qs}` : ''}`,
      );
      setRows(data.rows ?? []);
    } catch (e: any) {
      setToast(`Load failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }, [statusFilter, familyFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  async function doApprove(channelset_id: string) {
    const note = approveNote[channelset_id] ?? '';
    try {
      await apiFetch(`/v1/efos/rip/channelsets/${channelset_id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ note: note || null }),
        headers: { 'Content-Type': 'application/json' },
      });
      setToast('ChannelSet approved ✓');
      load();
    } catch (e: any) {
      setToast(`Approve failed: ${e.message}`);
    }
  }

  async function doArchive(channelset_id: string) {
    if (!confirm(`Archive channelset ${channelset_id}? This cannot be undone.`)) return;
    try {
      await apiFetch(`/v1/efos/rip/channelsets/${channelset_id}/archive`, { method: 'POST' });
      setToast('ChannelSet archived');
      load();
    } catch (e: any) {
      setToast(`Archive failed: ${e.message}`);
    }
  }

  return (
    <div style={{ padding: 24, maxWidth: 1500, margin: '0 auto' }}>
      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 100, padding: '10px 18px', background: '#1a1a1a', border: '1px solid #333', borderRadius: 10, fontSize: 13, fontWeight: 700 }}>
          {toast}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 900 }}>ChannelSet Registry</div>
          <div style={{ opacity: 0.6, fontSize: 12 }}>Device plane ordering — same governance tier as ICC profiles. Staged → Approved → production-eligible.</div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={selectS()}>
            <option value="">Staged + Approved</option>
            <option value="staged">Staged only</option>
            <option value="approved">Approved only</option>
            <option value="archived">Archived</option>
          </select>
          <input
            value={familyFilter}
            onChange={e => setFamilyFilter(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && load()}
            placeholder="Filter printer_family"
            style={inputS()}
          />
          <button style={btnS()} onClick={load} disabled={busy}>{busy ? 'Loading…' : 'Refresh'}</button>
        </div>
      </div>

      {/* Table */}
      <div style={{ border: '1px solid #1f1f1f', borderRadius: 16, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thS()}>Name</th>
              <th style={thS()}>Status</th>
              <th style={thS()}>Family · Ink Set</th>
              <th style={thS()}>Channels</th>
              <th style={thS()}>SHA-256</th>
              <th style={thS()}>Approved By · At</th>
              <th style={thS()}>Attestation</th>
              <th style={thS()}>Updated</th>
              <th style={thS()}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => {
              const channelKeys: string[] = r.channelset_json?.ordered_channels ?? [];
              return (
                <tr key={r.channelset_id}>
                  <td style={tdS()}>
                    <div style={{ fontWeight: 600 }}>{r.name}</div>
                    <div style={{ fontSize: 10, opacity: 0.55, marginTop: 2, fontFamily: 'monospace' }}>{r.channelset_id}</div>
                  </td>
                  <td style={tdS()}>
                    <Badge tone={r.status === 'approved' ? 'good' : r.status === 'staged' ? 'warn' : 'bad'}>
                      {r.status}
                    </Badge>
                  </td>
                  <td style={tdS()}>
                    <div style={{ fontSize: 11 }}>{r.printer_family}</div>
                    <div style={{ fontSize: 10, opacity: 0.6 }}>{r.ink_set}</div>
                  </td>
                  <td style={tdS()}>
                    {channelKeys.length > 0 ? (
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700 }}>{channelKeys.length} ch</div>
                        <div style={{ fontSize: 10, opacity: 0.65, fontFamily: 'monospace' }}>
                          {channelKeys.slice(0, 6).join(' ')}
                          {channelKeys.length > 6 ? ` +${channelKeys.length - 6}` : ''}
                        </div>
                      </div>
                    ) : (
                      <span style={{ opacity: 0.4, fontSize: 11 }}>—</span>
                    )}
                  </td>
                  <td style={tdS()}>
                    <span style={{ fontFamily: 'monospace', fontSize: 11 }} title={r.channelset_sha256}>
                      {shortHash(r.channelset_sha256)}
                    </span>
                    <button
                      onClick={() => { navigator.clipboard.writeText(r.channelset_sha256); setToast('Copied SHA-256'); }}
                      style={{ ...btnSmS(), marginLeft: 4, fontSize: 9, padding: '2px 5px' }}
                    >
                      Copy
                    </button>
                  </td>
                  <td style={tdS()}>
                    {r.approved_by ? (
                      <div>
                        <div style={{ fontSize: 11 }}>{r.approved_by}</div>
                        <div style={{ fontSize: 10, opacity: 0.6 }}>{r.approved_at ? relTime(r.approved_at) : '—'}</div>
                        {r.approval_note && (
                          <div style={{ fontSize: 10, opacity: 0.5, fontStyle: 'italic', marginTop: 2 }}>{r.approval_note}</div>
                        )}
                      </div>
                    ) : (
                      <span style={{ opacity: 0.35, fontSize: 11 }}>Not approved</span>
                    )}
                  </td>
                  <td style={tdS()}>
                    {r.approval_attestation_id ? (
                      <div>
                        <span style={{ fontFamily: 'monospace', fontSize: 10, opacity: 0.8 }} title={r.approval_attestation_id}>
                          {shortHash(r.approval_attestation_id)}
                        </span>
                        <button
                          onClick={() => { navigator.clipboard.writeText(r.approval_attestation_id!); setToast('Copied attestation ID'); }}
                          style={{ ...btnSmS(), marginLeft: 4, fontSize: 9, padding: '2px 5px' }}
                        >
                          Copy
                        </button>
                      </div>
                    ) : (
                      <span style={{ opacity: 0.35, fontSize: 10 }}>—</span>
                    )}
                  </td>
                  <td style={tdS()}>
                    <span style={{ fontSize: 11 }}>{relTime(r.updated_at)}</span>
                  </td>
                  <td style={tdS()}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <button style={btnSmS()} onClick={() => setDetail(r)}>Detail</button>
                      {r.status === 'staged' && (
                        <div style={{ display: 'flex', gap: 4 }}>
                          <input
                            value={approveNote[r.channelset_id] ?? ''}
                            onChange={e => setApproveNote(n => ({ ...n, [r.channelset_id]: e.target.value }))}
                            placeholder="Approval note…"
                            style={{ ...inputS(), width: 110, fontSize: 10, padding: '3px 6px' }}
                          />
                          <button
                            style={{ ...btnSmS(), background: '#0f1a0f', borderColor: '#1a3a1a' }}
                            onClick={() => doApprove(r.channelset_id)}
                          >
                            Approve
                          </button>
                        </div>
                      )}
                      {r.status !== 'archived' && (
                        <button
                          style={{ ...btnSmS(), background: '#1a0f0f', borderColor: '#3a1a1a' }}
                          onClick={() => doArchive(r.channelset_id)}
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!rows.length && (
              <tr><td style={tdS()} colSpan={9}>No channelsets found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Detail Modal */}
      {detail && (
        <div style={overlayS()} onClick={() => setDetail(null)}>
          <div style={modalS()} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 6 }}>ChannelSet: {detail.name}</div>
            <div style={{ marginBottom: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Badge tone={detail.status === 'approved' ? 'good' : detail.status === 'staged' ? 'warn' : 'bad'}>{detail.status}</Badge>
              <span style={{ fontSize: 12, opacity: 0.7 }}>{detail.printer_family} · {detail.ink_set}</span>
              {detail.approved_by && (
                <span style={{ fontSize: 11, opacity: 0.6 }}>Approved by {detail.approved_by} · {detail.approved_at ? relTime(detail.approved_at) : ''}</span>
              )}
            </div>
            {detail.channelset_json?.ordered_channels && (
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>Channel Order ({detail.channelset_json.ordered_channels.length} channels)</div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {detail.channelset_json.ordered_channels.map((ch, i) => (
                    <span key={ch} style={{ padding: '2px 7px', background: '#111', border: '1px solid #2a2a2a', borderRadius: 6, fontSize: 11, fontFamily: 'monospace' }}>
                      <span style={{ opacity: 0.4, fontSize: 9 }}>{i}</span> {ch}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <pre style={preS()}>{JSON.stringify(detail, null, 2)}</pre>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <button style={btnS()} onClick={() => setDetail(null)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Badge ────────────────────────────────────────────────────────

function Badge({ tone, children }: { tone: 'good' | 'bad' | 'warn' | 'neutral'; children: React.ReactNode }) {
  const bg = { good: '#0f1a0f', bad: '#2a0f0f', warn: '#1a1a0f', neutral: '#111' }[tone];
  const border = { good: '#1a3a1a', bad: '#3a1a1a', warn: '#3a3a0f', neutral: '#333' }[tone];
  return (
    <span style={{ display: 'inline-flex', padding: '2px 10px', borderRadius: 999, border: `1px solid ${border}`, background: bg, fontSize: 11, fontWeight: 800 }}>
      {children}
    </span>
  );
}

// ── Style helpers ────────────────────────────────────────────────

function btnS(): React.CSSProperties {
  return { padding: '8px 12px', borderRadius: 10, border: '1px solid #333', background: '#111', color: '#fff', cursor: 'pointer', fontWeight: 800, fontSize: 12 };
}
function btnSmS(): React.CSSProperties {
  return { padding: '4px 8px', borderRadius: 8, border: '1px solid #333', background: '#111', color: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 11 };
}
function thS(): React.CSSProperties {
  return { textAlign: 'left', padding: 10, fontSize: 12, borderBottom: '1px solid #1f1f1f', background: '#0b0b0b' };
}
function tdS(): React.CSSProperties {
  return { padding: 10, fontSize: 12, borderBottom: '1px solid #161616', verticalAlign: 'top' };
}
function selectS(): React.CSSProperties {
  return { padding: '8px 10px', borderRadius: 10, border: '1px solid #333', background: '#0b0b0b', color: '#fff', fontSize: 12 };
}
function inputS(): React.CSSProperties {
  return { padding: '8px 10px', borderRadius: 10, border: '1px solid #333', background: '#0b0b0b', color: '#fff', fontSize: 12, width: 180 };
}
function overlayS(): React.CSSProperties {
  return { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' };
}
function modalS(): React.CSSProperties {
  return { width: 'min(780px, 96%)', maxHeight: '88vh', overflowY: 'auto', borderRadius: 16, border: '1px solid #2a2a2a', background: '#0f0f0f', padding: 22 };
}
function preS(): React.CSSProperties {
  return { padding: 12, background: '#0b0b0b', border: '1px solid #1f1f1f', borderRadius: 10, fontSize: 11, fontFamily: 'monospace', overflow: 'auto', maxHeight: 400 };
}
