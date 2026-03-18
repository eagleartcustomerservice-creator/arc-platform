'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../../../lib/api';

// ── Types ─────────────────────────────────────────────────────────

interface QaRow {
  qa_run_id: string;
  printer_device_id: string;
  profile_id: string | null;
  transform_spec_id: string | null;
  media_sku: string | null;
  target_type: string;
  status: string;
  delta_e_mean: number | null;
  delta_e_p95: number | null;
  delta_e_max: number | null;
  delta_e_formula: string;
  patches_measured: number | null;
  patches_pass: number | null;
  patches_fail: number | null;
  pass_threshold: number;
  passed_policy: number;
  policy_id: string | null;
  measurement_device: string | null;
  illuminant: string | null;
  observer: string | null;
  completed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface CreateQaForm {
  printer_device_id: string;
  profile_id: string;
  media_sku: string;
  target_type: string;
  measurement_device: string;
  illuminant: string;
  delta_e_formula: string;
  pass_threshold: string;
}

interface CompleteForm {
  delta_e_mean: string;
  delta_e_p95: string;
  delta_e_max: string;
  patches_measured: string;
  patches_pass: string;
  patches_fail: string;
}

// ── Helpers ───────────────────────────────────────────────────────

function relTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

function deBadge(val: number | null, threshold: number): React.ReactNode {
  if (val === null) return <span style={{ color: '#6b7280' }}>—</span>;
  const color = val <= threshold * 0.5 ? '#22c55e'
    : val <= threshold ? '#f59e0b'
    : '#ef4444';
  return <span style={{ color, fontWeight: 700, fontFamily: 'monospace' }}>{val.toFixed(3)}</span>;
}

const STATUS_COLOR: Record<string, string> = {
  pending:    '#f59e0b',
  measuring:  '#60a5fa',
  complete:   '#22c55e',
  failed:     '#ef4444',
};

const DEFAULT_CREATE: CreateQaForm = {
  printer_device_id: '',
  profile_id: '',
  media_sku: '',
  target_type: 'IT8',
  measurement_device: '',
  illuminant: 'D50',
  delta_e_formula: 'CIEDE2000',
  pass_threshold: '3.0',
};

const DEFAULT_COMPLETE: CompleteForm = {
  delta_e_mean: '',
  delta_e_p95: '',
  delta_e_max: '',
  patches_measured: '',
  patches_pass: '',
  patches_fail: '',
};

// ── Page Component ────────────────────────────────────────────────

export default function QaRunsPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [rows, setRows] = useState<QaRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [detail, setDetail] = useState<QaRow | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<CreateQaForm>(DEFAULT_CREATE);
  const [completeTarget, setCompleteTarget] = useState<QaRow | null>(null);
  const [completeForm, setCompleteForm] = useState<CompleteForm>(DEFAULT_COMPLETE);
  const [submitting, setSubmitting] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (statusFilter) params.set('status', statusFilter);
      if (deviceFilter) params.set('device_id', deviceFilter);
      const data = await apiFetch<{ ok: boolean; rows: QaRow[] }>(
        `/v1/efos/color/qa-runs?${params}`,
      );
      setRows(data.rows ?? []);
    } catch (e: any) {
      showToast(`Load failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }, [statusFilter, deviceFilter]);

  useEffect(() => { load(); }, [load]);

  async function doCreate() {
    if (!createForm.printer_device_id) { showToast('Printer device ID required'); return; }
    setSubmitting(true);
    try {
      const data = await apiFetch<{ ok: boolean; qa_run_id: string }>(
        '/v1/efos/color/qa-runs',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            printer_device_id: createForm.printer_device_id,
            profile_id: createForm.profile_id || undefined,
            media_sku: createForm.media_sku || undefined,
            target_type: createForm.target_type,
            measurement_device: createForm.measurement_device || undefined,
            illuminant: createForm.illuminant,
            delta_e_formula: createForm.delta_e_formula,
            pass_threshold: parseFloat(createForm.pass_threshold),
          }),
        },
      );
      showToast(`QA run created — ${data.qa_run_id}`);
      setShowCreate(false);
      setCreateForm(DEFAULT_CREATE);
      load();
    } catch (e: any) {
      showToast(`Create failed: ${e.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function doComplete() {
    if (!completeTarget) return;
    if (!completeForm.delta_e_mean) { showToast('ΔE mean is required'); return; }
    setSubmitting(true);
    try {
      const body: Record<string, any> = {
        delta_e_mean: parseFloat(completeForm.delta_e_mean),
      };
      if (completeForm.delta_e_p95) body.delta_e_p95 = parseFloat(completeForm.delta_e_p95);
      if (completeForm.delta_e_max) body.delta_e_max = parseFloat(completeForm.delta_e_max);
      if (completeForm.patches_measured) body.patches_measured = parseInt(completeForm.patches_measured, 10);
      if (completeForm.patches_pass) body.patches_pass = parseInt(completeForm.patches_pass, 10);
      if (completeForm.patches_fail) body.patches_fail = parseInt(completeForm.patches_fail, 10);

      const data = await apiFetch<{ ok: boolean; drift_status?: string; drift_reason?: string }>(
        `/v1/efos/color/qa-runs/${completeTarget.qa_run_id}/complete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      showToast(`Completed. Drift: ${data.drift_status ?? 'n/a'}`);
      setCompleteTarget(null);
      setCompleteForm(DEFAULT_COMPLETE);
      load();
    } catch (e: any) {
      showToast(`Complete failed: ${e.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function doFail(qa_run_id: string) {
    if (!confirm('Mark this QA run as failed?')) return;
    try {
      await apiFetch(`/v1/efos/color/qa-runs/${qa_run_id}/fail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Marked failed by operator' }),
      });
      showToast('QA run failed');
      load();
      if (detail?.qa_run_id === qa_run_id) setDetail(null);
    } catch (e: any) {
      showToast(`Fail: ${e.message}`);
    }
  }

  const inp: React.CSSProperties = {
    width: '100%', background: '#111', border: '1px solid #333', borderRadius: 6,
    color: '#e5e7eb', padding: '7px 10px', fontSize: 13,
  };
  const sel: React.CSSProperties = { ...inp };

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto' }}>
      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 100, padding: '10px 18px', background: '#1a1a1a', border: '1px solid #333', borderRadius: 10, fontSize: 13, fontWeight: 700 }}>
          {toast}
        </div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Color QA Runs</h1>
          <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 13 }}>
            Spectrophotometer measurement runs. Each completed run updates the rolling drift state for its device+media pair.
          </p>
        </div>
        <button onClick={() => setShowCreate(v => !v)}
          style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 18px', fontWeight: 700, cursor: 'pointer', fontSize: 13 }}>
          {showCreate ? 'Cancel' : '+ New QA Run'}
        </button>
      </div>

      {/* Create Form */}
      {showCreate && (
        <div style={{ background: '#111', border: '1px solid #1e40af', borderRadius: 12, padding: 20, marginBottom: 20 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: 15, fontWeight: 700 }}>Create QA Run</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Printer Device ID *
              <input value={createForm.printer_device_id} onChange={e => setCreateForm(f => ({ ...f, printer_device_id: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} placeholder="device-001" />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Media SKU
              <input value={createForm.media_sku} onChange={e => setCreateForm(f => ({ ...f, media_sku: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} placeholder="GLOSSY-A1-300GSM" />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Profile ID (optional)
              <input value={createForm.profile_id} onChange={e => setCreateForm(f => ({ ...f, profile_id: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Target Type
              <select value={createForm.target_type} onChange={e => setCreateForm(f => ({ ...f, target_type: e.target.value }))}
                style={{ ...sel, marginTop: 4, display: 'block' }}>
                <option value="IT8">IT8</option>
                <option value="ISO12642">ISO 12642</option>
                <option value="TC9.18">TC9.18</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Measurement Device
              <input value={createForm.measurement_device} onChange={e => setCreateForm(f => ({ ...f, measurement_device: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} placeholder="X-Rite i1Pro 3" />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              ΔE Formula
              <select value={createForm.delta_e_formula} onChange={e => setCreateForm(f => ({ ...f, delta_e_formula: e.target.value }))}
                style={{ ...sel, marginTop: 4, display: 'block' }}>
                <option value="CIEDE2000">CIEDE2000 (recommended)</option>
                <option value="CMC">CMC</option>
                <option value="CIE76">CIE76</option>
              </select>
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Pass Threshold (ΔE)
              <input value={createForm.pass_threshold} onChange={e => setCreateForm(f => ({ ...f, pass_threshold: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} type="number" step="0.1" min="0.5" />
            </label>
          </div>
          <button onClick={doCreate} disabled={submitting}
            style={{ marginTop: 16, background: '#16a34a', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 22px', fontWeight: 700, cursor: 'pointer', fontSize: 13, opacity: submitting ? 0.6 : 1 }}>
            {submitting ? 'Creating…' : 'Create QA Run'}
          </button>
        </div>
      )}

      {/* Complete Measurement Form */}
      {completeTarget && (
        <div style={{ background: '#0c1a0c', border: '1px solid #166534', borderRadius: 12, padding: 20, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#22c55e' }}>
              Complete Measurements — {completeTarget.printer_device_id}
            </h3>
            <button onClick={() => setCompleteTarget(null)} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: 18 }}>✕</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              ΔE Mean *
              <input value={completeForm.delta_e_mean} onChange={e => setCompleteForm(f => ({ ...f, delta_e_mean: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block', borderColor: '#166534' }} type="number" step="0.001" min="0" placeholder="e.g. 1.234" />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              ΔE P95
              <input value={completeForm.delta_e_p95} onChange={e => setCompleteForm(f => ({ ...f, delta_e_p95: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} type="number" step="0.001" min="0" placeholder="optional" />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              ΔE Max
              <input value={completeForm.delta_e_max} onChange={e => setCompleteForm(f => ({ ...f, delta_e_max: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} type="number" step="0.001" min="0" placeholder="optional" />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Patches Measured
              <input value={completeForm.patches_measured} onChange={e => setCompleteForm(f => ({ ...f, patches_measured: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} type="number" min="0" />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Patches Pass
              <input value={completeForm.patches_pass} onChange={e => setCompleteForm(f => ({ ...f, patches_pass: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} type="number" min="0" />
            </label>
            <label style={{ fontSize: 12, color: '#9ca3af' }}>
              Patches Fail
              <input value={completeForm.patches_fail} onChange={e => setCompleteForm(f => ({ ...f, patches_fail: e.target.value }))}
                style={{ ...inp, marginTop: 4, display: 'block' }} type="number" min="0" />
            </label>
          </div>
          <button onClick={doComplete} disabled={submitting}
            style={{ marginTop: 16, background: '#16a34a', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 22px', fontWeight: 700, cursor: 'pointer', fontSize: 13, opacity: submitting ? 0.6 : 1 }}>
            {submitting ? 'Submitting…' : 'Submit Measurements & Update Drift'}
          </button>
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        {['', 'pending', 'complete', 'failed'].map(s => (
          <button key={s || 'all'} onClick={() => setStatusFilter(s)}
            style={{ padding: '5px 14px', borderRadius: 20, border: `1px solid ${statusFilter === s ? '#2563eb' : '#333'}`, background: statusFilter === s ? '#1e3a8a' : 'transparent', color: statusFilter === s ? '#93c5fd' : '#9ca3af', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
            {s || 'All'}
          </button>
        ))}
        <input value={deviceFilter} onChange={e => setDeviceFilter(e.target.value)}
          style={{ background: '#111', border: '1px solid #333', borderRadius: 8, color: '#e5e7eb', padding: '5px 12px', fontSize: 12, width: 180 }}
          placeholder="Filter by device ID…" />
        <button onClick={load} style={{ marginLeft: 'auto', background: 'transparent', border: '1px solid #333', borderRadius: 8, color: '#9ca3af', padding: '5px 14px', cursor: 'pointer', fontSize: 12 }}>
          {busy ? 'Loading…' : '↻ Refresh'}
        </button>
      </div>

      {/* Table */}
      {rows.length === 0 && !busy ? (
        <div style={{ textAlign: 'center', color: '#6b7280', padding: '60px 0', fontSize: 14 }}>
          No QA runs found{statusFilter ? ` with status "${statusFilter}"` : ''}.
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #1f2937' }}>
              {['Device', 'Media', 'Target', 'ΔE Mean', 'ΔE P95', 'Patches', 'Policy', 'Status', 'Created', 'Actions'].map(h => (
                <th key={h} style={{ padding: '8px 10px', textAlign: 'left', color: '#6b7280', fontWeight: 600, fontSize: 11, textTransform: 'uppercase' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.qa_run_id} style={{ borderBottom: '1px solid #111', cursor: 'pointer' }}
                onClick={() => setDetail(detail?.qa_run_id === r.qa_run_id ? null : r)}>
                <td style={{ padding: '9px 10px', fontWeight: 600 }}>{r.printer_device_id}</td>
                <td style={{ padding: '9px 10px', color: '#9ca3af' }}>{r.media_sku ?? '—'}</td>
                <td style={{ padding: '9px 10px', color: '#9ca3af' }}>{r.target_type}</td>
                <td style={{ padding: '9px 10px' }}>{deBadge(r.delta_e_mean, r.pass_threshold)}</td>
                <td style={{ padding: '9px 10px' }}>{deBadge(r.delta_e_p95, r.pass_threshold)}</td>
                <td style={{ padding: '9px 10px', color: '#9ca3af', fontSize: 11 }}>
                  {r.patches_measured != null ? `${r.patches_pass ?? '?'}/${r.patches_measured}` : '—'}
                </td>
                <td style={{ padding: '9px 10px' }}>
                  {r.status === 'complete'
                    ? <span style={{ color: r.passed_policy ? '#22c55e' : '#ef4444', fontSize: 11, fontWeight: 700 }}>
                        {r.passed_policy ? '✓ PASS' : '✗ FAIL'}
                      </span>
                    : <span style={{ color: '#6b7280', fontSize: 11 }}>—</span>
                  }
                </td>
                <td style={{ padding: '9px 10px' }}>
                  <span style={{ color: STATUS_COLOR[r.status] ?? '#9ca3af', fontWeight: 700, fontSize: 11 }}>
                    {r.status.toUpperCase()}
                  </span>
                </td>
                <td style={{ padding: '9px 10px', color: '#6b7280', fontSize: 11 }} title={r.created_at}>{relTime(r.created_at)}</td>
                <td style={{ padding: '9px 10px' }} onClick={e => e.stopPropagation()}>
                  {r.status === 'pending' && (
                    <>
                      <button onClick={() => { setCompleteTarget(r); setCompleteForm(DEFAULT_COMPLETE); }}
                        style={{ marginRight: 6, background: '#166534', border: 'none', borderRadius: 6, color: '#4ade80', padding: '4px 10px', cursor: 'pointer', fontSize: 11, fontWeight: 700 }}>
                        Complete
                      </button>
                      <button onClick={() => doFail(r.qa_run_id)}
                        style={{ background: 'transparent', border: '1px solid #374151', borderRadius: 6, color: '#9ca3af', padding: '4px 10px', cursor: 'pointer', fontSize: 11 }}>
                        Fail
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Detail panel */}
      {detail && (
        <div style={{ marginTop: 20, background: '#0d1117', border: '1px solid #1f2937', borderRadius: 12, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              {detail.printer_device_id} · {detail.media_sku ?? 'no media'}
            </h3>
            <button onClick={() => setDetail(null)} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: 18 }}>✕</button>
          </div>
          <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 24px', fontSize: 12, color: '#9ca3af' }}>
            {[
              ['QA Run ID', detail.qa_run_id],
              ['Status', detail.status],
              ['Target Type', detail.target_type],
              ['ΔE Formula', detail.delta_e_formula],
              ['ΔE Mean', detail.delta_e_mean?.toFixed(4) ?? '—'],
              ['ΔE P95', detail.delta_e_p95?.toFixed(4) ?? '—'],
              ['ΔE Max', detail.delta_e_max?.toFixed(4) ?? '—'],
              ['Pass Threshold', String(detail.pass_threshold)],
              ['Policy Pass', detail.status === 'complete' ? (detail.passed_policy ? 'YES' : 'NO') : '—'],
              ['Measurement Device', detail.measurement_device ?? '—'],
              ['Illuminant', detail.illuminant ?? '—'],
              ['Observer', detail.observer ?? '—'],
              ['Profile', detail.profile_id ?? '—'],
              ['Transform Spec', detail.transform_spec_id ?? '—'],
              ['Completed', detail.completed_at ?? '—'],
              ['Created', detail.created_at],
            ].map(([k, v]) => (
              <div key={k}><span style={{ color: '#4b5563' }}>{k}: </span><span style={{ color: '#e5e7eb' }}>{v}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
