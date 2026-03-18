'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../../../lib/api';

// ── Types ────────────────────────────────────────────────────────

interface PolicyRow {
  policy_id: string;
  label: string;
  description: string | null;
  status: string;
  version: number;
  default_intent: string;
  default_bpc: number;
  allow_saturation_intent: number;
  allow_untagged_source: number;
  policy_hash: string | null;
  drift_warning_delta_e: number;
  drift_critical_delta_e: number;
  activated_at: string | null;
  retired_at: string | null;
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

// ── Page Component ───────────────────────────────────────────────

export default function ColorPoliciesPage() {
  const [statusFilter, setStatusFilter] = useState('active');
  const [rows, setRows] = useState<PolicyRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [detail, setDetail] = useState<PolicyRow | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const data = await apiFetch<{ ok: boolean; rows: PolicyRow[] }>(
        `/v1/efos/color/policies?status=${encodeURIComponent(statusFilter)}&limit=100`,
      );
      setRows(data.rows ?? []);
    } catch (e: any) {
      setToast(`Load failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  async function doActivate(policyId: string) {
    try {
      await apiFetch(`/v1/efos/color/policies/${policyId}/activate`, { method: 'POST' });
      setToast('Policy activated');
      load();
    } catch (e: any) {
      setToast(`Activate failed: ${e.message}`);
    }
  }

  async function doRetire(policyId: string) {
    try {
      await apiFetch(`/v1/efos/color/policies/${policyId}/retire`, { method: 'POST' });
      setToast('Policy retired');
      load();
    } catch (e: any) {
      setToast(`Retire failed: ${e.message}`);
    }
  }

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto' }}>
      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 100, padding: '10px 18px', background: '#1a1a1a', border: '1px solid #333', borderRadius: 10, fontSize: 13, fontWeight: 700 }}>
          {toast}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 900 }}>Color Policies</div>
          <div style={{ opacity: 0.6, fontSize: 12 }}>Governed allowed spaces, intents, BPC rules, and drift thresholds.</div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={selectS()}>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="retired">Retired</option>
          </select>
          <button style={btnS()} onClick={() => setShowCreate(true)}>+ New Policy</button>
          <button style={btnS()} onClick={load} disabled={busy}>{busy ? 'Loading\u2026' : 'Refresh'}</button>
        </div>
      </div>

      {/* Table */}
      <div style={{ marginTop: 16, border: '1px solid #1f1f1f', borderRadius: 16, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thS()}>Label</th>
              <th style={thS()}>Status</th>
              <th style={thS()}>Version</th>
              <th style={thS()}>Intent</th>
              <th style={thS()}>BPC</th>
              <th style={thS()}>Drift</th>
              <th style={thS()}>Hash</th>
              <th style={thS()}>Updated</th>
              <th style={thS()}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.policy_id}>
                <td style={tdS()}>{r.label}</td>
                <td style={tdS()}>
                  <Badge tone={r.status === 'active' ? 'good' : r.status === 'draft' ? 'warn' : 'neutral'}>{r.status}</Badge>
                </td>
                <td style={tdS()}>v{r.version}</td>
                <td style={tdS()}><span style={{ fontSize: 11 }}>{r.default_intent}</span></td>
                <td style={tdS()}>{r.default_bpc ? 'On' : 'Off'}</td>
                <td style={tdS()}>
                  <span style={{ fontSize: 11, fontFamily: 'monospace' }}>
                    W:{r.drift_warning_delta_e} C:{r.drift_critical_delta_e}
                  </span>
                </td>
                <td style={tdS()}>
                  {r.policy_hash ? (
                    <span style={{ fontFamily: 'monospace', fontSize: 11 }} title={r.policy_hash}>
                      {r.policy_hash.slice(0, 8)}\u2026{r.policy_hash.slice(-4)}
                    </span>
                  ) : <span style={{ opacity: 0.4 }}>\u2014</span>}
                </td>
                <td style={tdS()}><span style={{ fontSize: 11 }}>{relTime(r.updated_at)}</span></td>
                <td style={tdS()}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button style={btnSmS()} onClick={() => setDetail(r)}>Detail</button>
                    {r.status === 'draft' && (
                      <button style={btnSmS()} onClick={() => doActivate(r.policy_id)}>Activate</button>
                    )}
                    {r.status === 'active' && (
                      <button style={btnSmS()} onClick={() => doRetire(r.policy_id)}>Retire</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td style={tdS()} colSpan={9}>No policies found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <CreatePolicyModal
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); setStatusFilter('draft'); load(); setToast('Policy created'); }}
        />
      )}

      {/* Detail Modal */}
      {detail && (
        <PolicyDetailModal policy={detail} onClose={() => setDetail(null)} />
      )}
    </div>
  );
}

// ── Create Modal ─────────────────────────────────────────────────

function CreatePolicyModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [label, setLabel] = useState('');
  const [defaultIntent, setDefaultIntent] = useState('relative_colorimetric');
  const [bpc, setBpc] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!label.trim()) { setError('Label required'); return; }
    setBusy(true);
    try {
      await apiFetch('/v1/efos/color/policies', {
        method: 'POST',
        body: JSON.stringify({ label: label.trim(), default_intent: defaultIntent, default_bpc: bpc }),
      });
      onCreated();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={overlayS()} onClick={onClose}>
      <div style={modalS()} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 14 }}>Create Color Policy</div>

        <label style={labelS()}>Label</label>
        <input value={label} onChange={e => setLabel(e.target.value)} style={inputS()} placeholder="Production Default v1" />

        <label style={labelS()}>Default Intent</label>
        <select value={defaultIntent} onChange={e => setDefaultIntent(e.target.value)} style={selectS()}>
          <option value="relative_colorimetric">Relative Colorimetric</option>
          <option value="absolute_colorimetric">Absolute Colorimetric</option>
          <option value="perceptual">Perceptual</option>
          <option value="saturation">Saturation</option>
        </select>

        <label style={labelS()}>Black Point Compensation</label>
        <select value={bpc} onChange={e => setBpc(Number(e.target.value))} style={selectS()}>
          <option value={1}>Enabled</option>
          <option value={0}>Disabled</option>
        </select>

        {error && <div style={errS()}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
          <button style={btnS()} onClick={onClose}>Cancel</button>
          <button style={btnPrimaryS()} onClick={submit} disabled={busy}>{busy ? 'Creating\u2026' : 'Create Draft'}</button>
        </div>
      </div>
    </div>
  );
}

// ── Detail Modal ─────────────────────────────────────────────────

function PolicyDetailModal({ policy, onClose }: { policy: PolicyRow; onClose: () => void }) {
  return (
    <div style={overlayS()} onClick={onClose}>
      <div style={modalS()} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 14 }}>Policy: {policy.label}</div>
        <pre style={preS()}>{JSON.stringify(policy, null, 2)}</pre>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
          <button style={btnS()} onClick={onClose}>Close</button>
        </div>
      </div>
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
function btnPrimaryS(): React.CSSProperties {
  return { ...btnS(), background: '#1a1a1a', border: '1px solid #444' };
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
  return { padding: '8px 10px', borderRadius: 10, border: '1px solid #333', background: '#0b0b0b', color: '#fff', width: '100%' };
}
function labelS(): React.CSSProperties {
  return { display: 'block', fontSize: 11, fontWeight: 700, marginTop: 12, marginBottom: 4, opacity: 0.7 };
}
function overlayS(): React.CSSProperties {
  return { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' };
}
function modalS(): React.CSSProperties {
  return { width: 'min(640px, 95%)', maxHeight: '85vh', overflowY: 'auto', borderRadius: 16, border: '1px solid #2a2a2a', background: '#0f0f0f', padding: 20 };
}
function preS(): React.CSSProperties {
  return { padding: 12, background: '#0b0b0b', border: '1px solid #1f1f1f', borderRadius: 10, fontSize: 11, fontFamily: 'monospace', overflow: 'auto', maxHeight: 400 };
}
function errS(): React.CSSProperties {
  return { marginTop: 10, padding: 10, background: '#1a0f0f', border: '1px solid #333', borderRadius: 10, fontSize: 12, color: '#f88' };
}
