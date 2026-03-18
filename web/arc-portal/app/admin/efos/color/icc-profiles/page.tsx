'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../../../lib/api';

// ── Types ────────────────────────────────────────────────────────

interface IccRow {
  profile_id: string;
  name: string;
  description: string | null;
  color_space: string;
  profile_class: string;
  rendering_intent: string;
  sha256: string;
  file_size_bytes: number;
  role: string;
  status: string;
  approval_status: string;
  printer_family: string | null;
  ink_set: string | null;
  media_sku: string | null;
  mode_key: string | null;
  source_kind: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

// ── Helpers ──────────────────────────────────────────────────────

function relTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// ── Page Component ───────────────────────────────────────────────

export default function IccProfilesPage() {
  const [approvalFilter, setApprovalFilter] = useState('approved');
  const [roleFilter, setRoleFilter] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<IccRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [detail, setDetail] = useState<IccRow | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      let qs = `approval_status=${encodeURIComponent(approvalFilter)}&limit=100`;
      if (roleFilter) qs += `&role=${encodeURIComponent(roleFilter)}`;
      if (search.trim()) qs += `&search=${encodeURIComponent(search.trim())}`;

      const data = await apiFetch<{ ok: boolean; rows: IccRow[] }>(
        `/v1/efos/color/icc/profiles?${qs}`,
      );
      setRows(data.rows ?? []);
    } catch (e: any) {
      setToast(`Load failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }, [approvalFilter, roleFilter, search]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  async function doApprove(profileId: string) {
    try {
      await apiFetch(`/v1/efos/color/icc/profiles/${profileId}/approve`, { method: 'POST' });
      setToast('Profile approved');
      load();
    } catch (e: any) {
      setToast(`Approve failed: ${e.message}`);
    }
  }

  async function doDisable(profileId: string) {
    try {
      await apiFetch(`/v1/efos/color/icc/profiles/${profileId}/disable`, { method: 'POST' });
      setToast('Profile disabled');
      load();
    } catch (e: any) {
      setToast(`Disable failed: ${e.message}`);
    }
  }

  return (
    <div style={{ padding: 24, maxWidth: 1400, margin: '0 auto' }}>
      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 100, padding: '10px 18px', background: '#1a1a1a', border: '1px solid #333', borderRadius: 10, fontSize: 13, fontWeight: 700 }}>
          {toast}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 900 }}>ICC Registry</div>
          <div style={{ opacity: 0.6, fontSize: 12 }}>Hash-addressed profile storage with approval workflow.</div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={approvalFilter} onChange={e => setApprovalFilter(e.target.value)} style={selectS()}>
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
            <option value="disabled">Disabled</option>
          </select>
          <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} style={selectS()}>
            <option value="">All Roles</option>
            <option value="source">Source</option>
            <option value="device">Device</option>
            <option value="proof">Proof</option>
            <option value="working">Working</option>
          </select>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && load()}
            placeholder="Search name/hash/media"
            style={inputS()}
          />
          <button style={btnS()} onClick={load} disabled={busy}>{busy ? 'Loading\u2026' : 'Search'}</button>
        </div>
      </div>

      {/* Table */}
      <div style={{ marginTop: 16, border: '1px solid #1f1f1f', borderRadius: 16, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thS()}>Name</th>
              <th style={thS()}>Status</th>
              <th style={thS()}>Space</th>
              <th style={thS()}>Role</th>
              <th style={thS()}>Hash</th>
              <th style={thS()}>Size</th>
              <th style={thS()}>Device Binding</th>
              <th style={thS()}>Updated</th>
              <th style={thS()}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.profile_id}>
                <td style={tdS()}>
                  <div style={{ fontWeight: 600 }}>{r.name}</div>
                  {r.description && <div style={{ fontSize: 10, opacity: 0.6, marginTop: 2 }}>{r.description}</div>}
                </td>
                <td style={tdS()}>
                  <Badge tone={r.approval_status === 'approved' ? 'good' : r.approval_status === 'pending' ? 'warn' : 'bad'}>
                    {r.approval_status}
                  </Badge>
                </td>
                <td style={tdS()}>{r.color_space}</td>
                <td style={tdS()}><span style={{ fontSize: 11 }}>{r.role}</span></td>
                <td style={tdS()}>
                  <span style={{ fontFamily: 'monospace', fontSize: 11 }} title={r.sha256}>
                    {r.sha256.slice(0, 8)}\u2026{r.sha256.slice(-4)}
                  </span>
                </td>
                <td style={tdS()}>{fmtBytes(r.file_size_bytes)}</td>
                <td style={tdS()}>
                  <div style={{ fontSize: 11 }}>{r.printer_family || '\u2014'}</div>
                  <div style={{ fontSize: 10, opacity: 0.6 }}>
                    {r.media_sku || ''}{r.mode_key ? ` \u00B7 ${r.mode_key}` : ''}
                  </div>
                </td>
                <td style={tdS()}><span style={{ fontSize: 11 }}>{relTime(r.updated_at)}</span></td>
                <td style={tdS()}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button style={btnSmS()} onClick={() => setDetail(r)}>Detail</button>
                    {r.approval_status === 'pending' && (
                      <button style={{ ...btnSmS(), background: '#0f1a0f' }} onClick={() => doApprove(r.profile_id)}>Approve</button>
                    )}
                    {r.approval_status === 'approved' && (
                      <button style={{ ...btnSmS(), background: '#1a0f0f' }} onClick={() => doDisable(r.profile_id)}>Disable</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td style={tdS()} colSpan={9}>No profiles found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Detail Modal */}
      {detail && (
        <div style={overlayS()} onClick={() => setDetail(null)}>
          <div style={modalS()} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 14 }}>Profile: {detail.name}</div>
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
  return (
    <span style={{ display: 'inline-flex', padding: '2px 10px', borderRadius: 999, border: '1px solid #333', background: bg, fontSize: 11, fontWeight: 800 }}>
      {children}
    </span>
  );
}

// ── Style Helpers ────────────────────────────────────────────────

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
  return { padding: '8px 10px', borderRadius: 10, border: '1px solid #333', background: '#0b0b0b', color: '#fff' };
}
function inputS(): React.CSSProperties {
  return { padding: '8px 10px', borderRadius: 10, border: '1px solid #333', background: '#0b0b0b', color: '#fff', width: 200 };
}
function overlayS(): React.CSSProperties {
  return { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' };
}
function modalS(): React.CSSProperties {
  return { width: 'min(700px, 95%)', maxHeight: '85vh', overflowY: 'auto', borderRadius: 16, border: '1px solid #2a2a2a', background: '#0f0f0f', padding: 20 };
}
function preS(): React.CSSProperties {
  return { padding: 12, background: '#0b0b0b', border: '1px solid #1f1f1f', borderRadius: 10, fontSize: 11, fontFamily: 'monospace', overflow: 'auto', maxHeight: 400 };
}
