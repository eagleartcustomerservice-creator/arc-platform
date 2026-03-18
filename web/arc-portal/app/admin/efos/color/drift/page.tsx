'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../../../lib/api';

// ── Types ─────────────────────────────────────────────────────────

interface DriftRow {
  drift_state_id: string;
  printer_device_id: string;
  media_sku: string;
  profile_id: string | null;
  drift_status: 'ok' | 'warning' | 'critical' | 'blocked';
  rolling_mean_delta_e: number | null;
  rolling_max_delta_e: number | null;
  trend_slope: number | null;
  last_delta_e_mean: number | null;
  last_qa_run_id: string | null;
  last_qa_at: string | null;
  last_warning_at: string | null;
  last_critical_at: string | null;
  blocked_at: string | null;
  blocked_reason: string | null;
  cleared_at: string | null;
  cleared_by: string | null;
  prints_since_recal: number;
  last_recal_at: string | null;
  window_size: number;
  updated_at: string;
}

// ── Helpers ───────────────────────────────────────────────────────

function relTime(iso: string | null): string {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

function fmt(v: number | null, decimals = 3): string {
  return v !== null ? v.toFixed(decimals) : '—';
}

const DRIFT_CONFIG: Record<string, { bg: string; border: string; text: string; label: string }> = {
  ok:       { bg: '#052e16', border: '#166534', text: '#4ade80',  label: 'OK' },
  warning:  { bg: '#1c1003', border: '#854d0e', text: '#fbbf24',  label: 'WARNING' },
  critical: { bg: '#1c0505', border: '#991b1b', text: '#f87171',  label: 'CRITICAL' },
  blocked:  { bg: '#0f0313', border: '#6d28d9', text: '#c084fc',  label: 'BLOCKED' },
};

function TrendArrow({ slope }: { slope: number | null }) {
  if (slope === null) return <span style={{ color: '#6b7280' }}>—</span>;
  if (Math.abs(slope) < 0.05) return <span style={{ color: '#6b7280' }}>→ stable</span>;
  if (slope > 0) return <span style={{ color: '#f59e0b' }}>↑ {slope.toFixed(3)} / run</span>;
  return <span style={{ color: '#22c55e' }}>↓ {Math.abs(slope).toFixed(3)} / run</span>;
}

// ── Page Component ────────────────────────────────────────────────

export default function DriftMonitorPage() {
  const [driftFilter, setDriftFilter] = useState('');
  const [deviceFilter, setDeviceFilter] = useState('');
  const [rows, setRows] = useState<DriftRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [detail, setDetail] = useState<DriftRow | null>(null);
  const [resetTarget, setResetTarget] = useState<DriftRow | null>(null);
  const [resetReason, setResetReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const params = new URLSearchParams({ limit: '500' });
      if (driftFilter) params.set('drift_status', driftFilter);
      if (deviceFilter) params.set('device_id', deviceFilter);
      const data = await apiFetch<{ ok: boolean; rows: DriftRow[] }>(
        `/v1/efos/color/drift?${params}`,
      );
      setRows(data.rows ?? []);
    } catch (e: any) {
      showToast(`Load failed: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }, [driftFilter, deviceFilter]);

  useEffect(() => { load(); }, [load]);

  async function doReset() {
    if (!resetTarget) return;
    if (!resetReason.trim()) { showToast('Reason is required to reset drift state'); return; }
    setSubmitting(true);
    try {
      await apiFetch(
        `/v1/efos/color/drift/${encodeURIComponent(resetTarget.printer_device_id)}/${encodeURIComponent(resetTarget.media_sku)}/reset`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: resetReason }),
        },
      );
      showToast(`Drift reset for ${resetTarget.printer_device_id} + ${resetTarget.media_sku}`);
      setResetTarget(null);
      setResetReason('');
      load();
    } catch (e: any) {
      showToast(`Reset failed: ${e.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  // Summary counts
  const counts = rows.reduce((acc, r) => {
    acc[r.drift_status] = (acc[r.drift_status] ?? 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  return (
    <div style={{ padding: 24, maxWidth: 1280, margin: '0 auto' }}>
      {/* Toast */}
      {toast && (
        <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 100, padding: '10px 18px', background: '#1a1a1a', border: '1px solid #333', borderRadius: 10, fontSize: 13, fontWeight: 700 }}>
          {toast}
        </div>
      )}

      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>Drift Monitor</h1>
        <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 13 }}>
          Real-time ΔE00 drift tracking per printer device + media pair. Closed-loop: every QA run updates rolling stats.
        </p>
      </div>

      {/* Status Summary Cards */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24, flexWrap: 'wrap' }}>
        {(['ok', 'warning', 'critical', 'blocked'] as const).map(s => {
          const cfg = DRIFT_CONFIG[s];
          const n = counts[s] ?? 0;
          return (
            <div key={s}
              onClick={() => setDriftFilter(driftFilter === s ? '' : s)}
              style={{
                flex: '1 1 160px', background: cfg.bg, border: `2px solid ${driftFilter === s ? cfg.text : cfg.border}`,
                borderRadius: 12, padding: '14px 18px', cursor: 'pointer',
                boxShadow: driftFilter === s ? `0 0 0 3px ${cfg.border}` : undefined,
              }}>
              <div style={{ color: cfg.text, fontWeight: 800, fontSize: 28 }}>{n}</div>
              <div style={{ color: cfg.text, fontSize: 12, fontWeight: 700, marginTop: 2 }}>{cfg.label}</div>
              <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>device+media pairs</div>
            </div>
          );
        })}
        <div style={{ flex: '1 1 160px', background: '#111', border: '1px solid #1f2937', borderRadius: 12, padding: '14px 18px' }}>
          <div style={{ color: '#e5e7eb', fontWeight: 800, fontSize: 28 }}>{rows.length}</div>
          <div style={{ color: '#9ca3af', fontSize: 12, fontWeight: 700, marginTop: 2 }}>TOTAL</div>
          <div style={{ color: '#6b7280', fontSize: 11, marginTop: 4 }}>monitored pairs</div>
        </div>
      </div>

      {/* Reset Modal */}
      {resetTarget && (
        <div style={{ background: '#0f0313', border: '1px solid #7c3aed', borderRadius: 12, padding: 20, marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#c084fc' }}>
              Reset Drift — {resetTarget.printer_device_id} + {resetTarget.media_sku}
            </h3>
            <button onClick={() => setResetTarget(null)} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: 18 }}>✕</button>
          </div>
          <p style={{ fontSize: 13, color: '#9ca3af', margin: '0 0 14px' }}>
            This clears the drift block, resets the rolling window, and sets prints_since_recal to 0.
            Only perform this after confirmed hardware recalibration.
          </p>
          {resetTarget.blocked_reason && (
            <div style={{ background: '#1c0f2a', borderRadius: 8, padding: '8px 12px', marginBottom: 14, fontSize: 12, color: '#c084fc' }}>
              Current block reason: {resetTarget.blocked_reason}
            </div>
          )}
          <label style={{ fontSize: 12, color: '#9ca3af', display: 'block', marginBottom: 4 }}>
            Reason for reset (required) *
          </label>
          <input
            value={resetReason}
            onChange={e => setResetReason(e.target.value)}
            style={{ width: '100%', background: '#111', border: '1px solid #7c3aed', borderRadius: 6, color: '#e5e7eb', padding: '7px 10px', fontSize: 13, marginBottom: 14 }}
            placeholder="e.g. Print head replaced and recalibrated by technician J.Smith"
          />
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={doReset} disabled={submitting}
              style={{ background: '#7c3aed', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 22px', fontWeight: 700, cursor: 'pointer', fontSize: 13, opacity: submitting ? 0.6 : 1 }}>
              {submitting ? 'Resetting…' : 'Confirm Reset'}
            </button>
            <button onClick={() => setResetTarget(null)}
              style={{ background: 'transparent', border: '1px solid #374151', borderRadius: 8, color: '#9ca3af', padding: '8px 18px', cursor: 'pointer', fontSize: 13 }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={deviceFilter} onChange={e => setDeviceFilter(e.target.value)}
          style={{ background: '#111', border: '1px solid #333', borderRadius: 8, color: '#e5e7eb', padding: '5px 12px', fontSize: 12, width: 200 }}
          placeholder="Filter by device ID…" />
        {driftFilter && (
          <button onClick={() => setDriftFilter('')}
            style={{ background: DRIFT_CONFIG[driftFilter]?.bg, border: `1px solid ${DRIFT_CONFIG[driftFilter]?.border}`, borderRadius: 8, color: DRIFT_CONFIG[driftFilter]?.text, padding: '5px 14px', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
            {driftFilter.toUpperCase()} ✕
          </button>
        )}
        <button onClick={load} style={{ marginLeft: 'auto', background: 'transparent', border: '1px solid #333', borderRadius: 8, color: '#9ca3af', padding: '5px 14px', cursor: 'pointer', fontSize: 12 }}>
          {busy ? 'Loading…' : '↻ Refresh'}
        </button>
      </div>

      {/* Grid of drift state cards */}
      {rows.length === 0 && !busy ? (
        <div style={{ textAlign: 'center', color: '#6b7280', padding: '60px 0', fontSize: 14 }}>
          No drift states recorded yet.{driftFilter ? ` (filter: ${driftFilter})` : ''} QA run completions will populate this table.
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14 }}>
          {rows.map(r => {
            const cfg = DRIFT_CONFIG[r.drift_status] ?? DRIFT_CONFIG.ok;
            return (
              <div key={r.drift_state_id}
                onClick={() => setDetail(detail?.drift_state_id === r.drift_state_id ? null : r)}
                style={{
                  background: cfg.bg, border: `1.5px solid ${cfg.border}`,
                  borderRadius: 12, padding: '14px 16px', cursor: 'pointer',
                  transition: 'border-color 0.15s',
                }}>
                {/* Card header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14, color: '#e5e7eb' }}>{r.printer_device_id}</div>
                    <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>{r.media_sku}</div>
                  </div>
                  <span style={{
                    background: cfg.border, color: cfg.text,
                    borderRadius: 6, padding: '3px 10px', fontSize: 11, fontWeight: 800,
                  }}>
                    {cfg.label}
                  </span>
                </div>

                {/* ΔE stats */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 12 }}>
                  {[
                    ['Rolling Mean', r.rolling_mean_delta_e],
                    ['Rolling Max', r.rolling_max_delta_e],
                    ['Last ΔE', r.last_delta_e_mean],
                  ].map(([label, val]) => (
                    <div key={label as string} style={{ background: 'rgba(0,0,0,0.3)', borderRadius: 8, padding: '8px 10px' }}>
                      <div style={{ fontSize: 10, color: '#6b7280', marginBottom: 2 }}>{label}</div>
                      <div style={{ fontSize: 16, fontWeight: 800, fontFamily: 'monospace', color: cfg.text }}>
                        {fmt(val as number | null)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Trend */}
                <div style={{ marginTop: 10, fontSize: 12 }}>
                  <span style={{ color: '#6b7280' }}>Trend: </span>
                  <TrendArrow slope={r.trend_slope} />
                </div>

                {/* Last QA */}
                <div style={{ marginTop: 8, fontSize: 11, color: '#6b7280' }}>
                  Last QA: {relTime(r.last_qa_at)} · {r.prints_since_recal} prints since recal
                </div>

                {/* Block info */}
                {r.drift_status === 'blocked' && (
                  <div style={{ marginTop: 10, background: 'rgba(0,0,0,0.4)', borderRadius: 8, padding: '8px 10px', fontSize: 11, color: '#c084fc' }}>
                    {r.blocked_reason ?? 'Blocked — reason unspecified'}
                  </div>
                )}

                {/* Actions */}
                {(r.drift_status === 'blocked' || r.drift_status === 'critical') && (
                  <button
                    onClick={e => { e.stopPropagation(); setResetTarget(r); setResetReason(''); }}
                    style={{ marginTop: 12, width: '100%', background: '#1e1130', border: `1px solid ${cfg.border}`, borderRadius: 8, color: cfg.text, padding: '7px 0', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                    Reset after Recalibration
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Detail side panel */}
      {detail && (
        <div style={{ marginTop: 20, background: '#0d1117', border: '1px solid #1f2937', borderRadius: 12, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              {detail.printer_device_id} + {detail.media_sku}
            </h3>
            <button onClick={() => setDetail(null)} style={{ background: 'transparent', border: 'none', color: '#6b7280', cursor: 'pointer', fontSize: 18 }}>✕</button>
          </div>
          <div style={{ marginTop: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 24px', fontSize: 12, color: '#9ca3af' }}>
            {[
              ['Drift State ID', detail.drift_state_id],
              ['Drift Status', detail.drift_status.toUpperCase()],
              ['Window Size', String(detail.window_size)],
              ['Rolling Mean ΔE', fmt(detail.rolling_mean_delta_e)],
              ['Rolling Max ΔE', fmt(detail.rolling_max_delta_e)],
              ['Trend Slope', detail.trend_slope !== null ? `${detail.trend_slope > 0 ? '+' : ''}${detail.trend_slope.toFixed(4)} / run` : '—'],
              ['Last ΔE Mean', fmt(detail.last_delta_e_mean)],
              ['Last QA Run', detail.last_qa_run_id ?? '—'],
              ['Last QA At', relTime(detail.last_qa_at)],
              ['Last Warning', relTime(detail.last_warning_at)],
              ['Last Critical', relTime(detail.last_critical_at)],
              ['Blocked At', relTime(detail.blocked_at)],
              ['Blocked Reason', detail.blocked_reason ?? '—'],
              ['Cleared At', relTime(detail.cleared_at)],
              ['Cleared By', detail.cleared_by ?? '—'],
              ['Prints Since Recal', String(detail.prints_since_recal)],
              ['Last Recal', relTime(detail.last_recal_at)],
              ['Profile', detail.profile_id ?? '—'],
              ['Updated', relTime(detail.updated_at)],
            ].map(([k, v]) => (
              <div key={k}><span style={{ color: '#4b5563' }}>{k}: </span><span style={{ color: '#e5e7eb' }}>{v}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
