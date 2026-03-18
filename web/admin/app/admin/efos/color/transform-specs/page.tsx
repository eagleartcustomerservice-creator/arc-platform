'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../../../lib/api';

// ── Types ────────────────────────────────────────────────────────

interface TransformSpecRow {
  spec_id: string;
  label: string;
  version: number;
  status: string;
  source_profile_sha256: string;
  dest_profile_sha256: string;
  intent: string;
  bpc: number;
  adaptation: string;
  cmm_engine: string;
  cmm_engine_version: string;
  dither_mode: string;
  dither_seed: number | null;
  screening_params: Record<string, unknown> | null;
  ink_limit_mode: string;
  ink_limit_params: Record<string, unknown> | null;
  render_resolution_dpi: number;
  dot_pattern: string;
  policy_id: string | null;
  spec_hash: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface IccProfileOption {
  profile_id: string;
  name: string;
  sha256: string;
  color_space: string;
  role: string;
}

// ── Screening param types ────────────────────────────────────────

type OrderedParams = {
  schema_version: 1;
  matrix: 'bayer' | 'clustered_dot';
  matrix_size: 4 | 8 | 16 | 32;
  strength: number;
  rotate_degrees: number;
  highlight_clip: number;
  shadow_clip: number;
};

type EdParams = {
  schema_version: 1;
  kernel: 'floyd_steinberg' | 'cortex_judice_ninke' | 'stucki' | 'atkinson';
  serpentine: boolean;
  strength: number;
  noise: { enabled: boolean; amount: number };
  edge_handling: 'clamp' | 'wrap' | 'mirror';
  quantization: { schema_version: 1; levels: number; curve: 'linear' };
};

type StochParams = {
  schema_version: 1;
  grain: number;
  threshold_jitter: number;
  blue_noise: boolean;
  highlight_protect: number;
};

// ── Helpers ──────────────────────────────────────────────────────

function relTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

const INTENT_ABBR: Record<string, string> = {
  perceptual: 'PER',
  relative_colorimetric: 'RelC',
  absolute_colorimetric: 'AbsC',
  saturation: 'SAT',
};

// ── Page Component ───────────────────────────────────────────────

export default function TransformSpecsPage() {
  const [statusFilter, setStatusFilter] = useState('active');
  const [rows, setRows] = useState<TransformSpecRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [detail, setDetail] = useState<TransformSpecRow | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [profiles, setProfiles] = useState<IccProfileOption[]>([]);

  // Create form state
  const [label, setLabel] = useState('');
  const [srcProfileId, setSrcProfileId] = useState('');
  const [destProfileId, setDestProfileId] = useState('');
  const [intent, setIntent] = useState('relative_colorimetric');
  const [bpc, setBpc] = useState(true);
  const [cmmVersion, setCmmVersion] = useState('2.16');
  const [resDpi, setResDpi] = useState(600);
  const [dotPattern, setDotPattern] = useState('round');
  const [screenMode, setScreenMode] = useState<'ordered' | 'error_diffusion' | 'stochastic'>('error_diffusion');
  const [seed, setSeed] = useState(42);

  // Mode-specific params
  const [orderedP, setOrderedP] = useState<OrderedParams>({
    schema_version: 1, matrix: 'bayer', matrix_size: 8,
    strength: 1.0, rotate_degrees: 0, highlight_clip: 0, shadow_clip: 0,
  });
  const [edP, setEdP] = useState<EdParams>({
    schema_version: 1, kernel: 'floyd_steinberg', serpentine: true,
    strength: 1.0, noise: { enabled: true, amount: 0.03 }, edge_handling: 'clamp',
    quantization: { schema_version: 1, levels: 2, curve: 'linear' },
  });
  const [stochP, setStochP] = useState<StochParams>({
    schema_version: 1, grain: 4, threshold_jitter: 0.08,
    blue_noise: true, highlight_protect: 0.05,
  });

  // ── Load ──────────────────────────────────────────────────────

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const data = await apiFetch<{ ok: boolean; rows: TransformSpecRow[] }>(
        `/v1/efos/color/transform-specs?status=${encodeURIComponent(statusFilter)}&limit=100`,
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

  // Load approved profiles for create form
  async function loadProfiles() {
    try {
      const data = await apiFetch<{ ok: boolean; rows: IccProfileOption[] }>(
        `/v1/efos/color/icc/profiles?approval_status=approved&limit=200`,
      );
      setProfiles(data.rows ?? []);
    } catch { /* ignore */ }
  }

  function openCreate() {
    loadProfiles();
    setShowCreate(true);
  }

  // ── Create ────────────────────────────────────────────────────

  async function doCreate() {
    if (!label.trim() || !srcProfileId || !destProfileId) {
      setToast('Label, source profile, and dest profile are required');
      return;
    }

    const params =
      screenMode === 'ordered' ? orderedP :
      screenMode === 'error_diffusion' ? edP :
      stochP;

    try {
      await apiFetch(`/v1/efos/color/transform-specs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: label.trim(),
          source_profile_id: srcProfileId,
          dest_profile_id: destProfileId,
          intent,
          bpc,
          cmm_engine_version: cmmVersion,
          screening: { mode: screenMode, seed, params },
          render_resolution_dpi: resDpi,
          dot_pattern: dotPattern,
        }),
      });
      setToast('TransformSpec created');
      setShowCreate(false);
      load();
    } catch (e: any) {
      setToast(`Create failed: ${e.message}`);
    }
  }

  // ── Archive ───────────────────────────────────────────────────

  async function doArchive(specId: string) {
    try {
      await apiFetch(`/v1/efos/color/transform-specs/${specId}/archive`, { method: 'POST' });
      setToast('Spec archived');
      load();
    } catch (e: any) {
      setToast(`Archive failed: ${e.message}`);
    }
  }

  // ── Render ────────────────────────────────────────────────────

  return (
    <div style={{ padding: 24, maxWidth: 1400, margin: '0 auto' }}>
      {/* Toast */}
      {toast && (
        <div style={toastS()}>{toast}</div>
      )}

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 20, fontWeight: 900 }}>Transform Specs</div>
          <div style={{ opacity: 0.6, fontSize: 12 }}>Immutable, hash-locked color transform plans with mode-validated screening.</div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={selectS()}>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="superseded">Superseded</option>
          </select>
          <button style={btnS()} onClick={load} disabled={busy}>{busy ? 'Loading\u2026' : 'Refresh'}</button>
          <button style={{ ...btnS(), background: '#0f1a0f' }} onClick={openCreate}>+ Create Spec</button>
        </div>
      </div>

      {/* Table */}
      <div style={{ marginTop: 16, border: '1px solid #1f1f1f', borderRadius: 16, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thS()}>Label</th>
              <th style={thS()}>Status</th>
              <th style={thS()}>Intent</th>
              <th style={thS()}>Screening</th>
              <th style={thS()}>DPI</th>
              <th style={thS()}>Hash</th>
              <th style={thS()}>Updated</th>
              <th style={thS()}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.spec_id}>
                <td style={tdS()}>
                  <div style={{ fontWeight: 600 }}>{r.label}</div>
                  <div style={{ fontSize: 10, opacity: 0.6, fontFamily: 'monospace' }}>{r.spec_id}</div>
                </td>
                <td style={tdS()}>
                  <Badge tone={r.status === 'active' ? 'good' : r.status === 'archived' ? 'neutral' : 'warn'}>
                    {r.status}
                  </Badge>
                </td>
                <td style={tdS()}><span style={{ fontSize: 11 }}>{INTENT_ABBR[r.intent] ?? r.intent}</span></td>
                <td style={tdS()}>
                  <Badge tone="neutral">{r.dither_mode}</Badge>
                  {r.dither_seed != null && (
                    <span style={{ fontSize: 10, opacity: 0.6, marginLeft: 6, fontFamily: 'monospace' }}>
                      seed={r.dither_seed}
                    </span>
                  )}
                </td>
                <td style={tdS()}><span style={{ fontSize: 11 }}>{r.render_resolution_dpi}</span></td>
                <td style={tdS()}>
                  <span style={{ fontFamily: 'monospace', fontSize: 11 }} title={r.spec_hash}>
                    {r.spec_hash.slice(0, 8)}{'\u2026'}{r.spec_hash.slice(-4)}
                  </span>
                </td>
                <td style={tdS()}><span style={{ fontSize: 11 }}>{relTime(r.updated_at)}</span></td>
                <td style={tdS()}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button style={btnSmS()} onClick={() => setDetail(r)}>Detail</button>
                    {r.status === 'active' && (
                      <button style={{ ...btnSmS(), background: '#1a0f0f' }} onClick={() => doArchive(r.spec_id)}>Archive</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td style={tdS()} colSpan={8}>No specs found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Detail Modal */}
      {detail && (
        <div style={overlayS()} onClick={() => setDetail(null)}>
          <div style={modalBaseS()} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 14 }}>Spec: {detail.label}</div>

            {/* Screening params highlight */}
            {detail.screening_params && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 800, marginBottom: 6 }}>
                  Screening: {detail.dither_mode} (seed={detail.dither_seed})
                </div>
                <pre style={preS()}>{JSON.stringify(detail.screening_params, null, 2)}</pre>
              </div>
            )}

            {/* Full dump */}
            <pre style={preS()}>{JSON.stringify(detail, null, 2)}</pre>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
              <button style={btnS()} onClick={() => setDetail(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div style={overlayS()} onClick={() => setShowCreate(false)}>
          <div style={{ ...modalBaseS(), width: 'min(820px, 95%)' }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 14 }}>Create TransformSpec</div>

            <div style={gridS()}>
              {/* ── Basic fields ── */}
              <Row label="Label">
                <input style={inputS()} value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. sRGB-to-EpsonP800-RelCol" />
              </Row>
              <Row label="Source Profile">
                <select style={selectS()} value={srcProfileId} onChange={e => setSrcProfileId(e.target.value)}>
                  <option value="">Select{'\u2026'}</option>
                  {profiles.map(p => <option key={p.profile_id} value={p.profile_id}>{p.name} ({p.color_space})</option>)}
                </select>
              </Row>
              <Row label="Dest Profile">
                <select style={selectS()} value={destProfileId} onChange={e => setDestProfileId(e.target.value)}>
                  <option value="">Select{'\u2026'}</option>
                  {profiles.map(p => <option key={p.profile_id} value={p.profile_id}>{p.name} ({p.color_space})</option>)}
                </select>
              </Row>
              <Row label="Intent">
                <select style={selectS()} value={intent} onChange={e => setIntent(e.target.value)}>
                  <option value="perceptual">perceptual</option>
                  <option value="relative_colorimetric">relative_colorimetric</option>
                  <option value="absolute_colorimetric">absolute_colorimetric</option>
                  <option value="saturation">saturation</option>
                </select>
              </Row>
              <Row label="BPC">
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                  <input type="checkbox" checked={bpc} onChange={e => setBpc(e.target.checked)} />
                  Black Point Compensation
                </label>
              </Row>
              <Row label="CMM Version">
                <input style={inputS()} value={cmmVersion} onChange={e => setCmmVersion(e.target.value)} />
              </Row>
              <Row label="Resolution (DPI)">
                <select style={selectS()} value={resDpi} onChange={e => setResDpi(parseInt(e.target.value, 10))}>
                  <option value={300}>300</option>
                  <option value={360}>360</option>
                  <option value={600}>600</option>
                  <option value={720}>720</option>
                  <option value={1200}>1200</option>
                  <option value={2400}>2400</option>
                </select>
              </Row>
              <Row label="Dot Pattern">
                <select style={selectS()} value={dotPattern} onChange={e => setDotPattern(e.target.value)}>
                  <option value="round">round</option>
                  <option value="diamond">diamond</option>
                  <option value="elliptical">elliptical</option>
                  <option value="line">line</option>
                </select>
              </Row>
            </div>

            {/* ── Screening Section ── */}
            <div style={{ marginTop: 18, padding: 14, border: '1px solid #1f1f1f', borderRadius: 12, background: '#0b0b0b' }}>
              <div style={{ fontSize: 13, fontWeight: 900, marginBottom: 10 }}>Screening Parameters</div>

              <div style={gridS()}>
                <Row label="Mode">
                  <select style={selectS()} value={screenMode} onChange={e => setScreenMode(e.target.value as any)}>
                    <option value="ordered">ordered</option>
                    <option value="error_diffusion">error_diffusion</option>
                    <option value="stochastic">stochastic</option>
                  </select>
                </Row>
                <Row label="Seed">
                  <input style={inputS()} type="number" value={seed} onChange={e => setSeed(parseInt(e.target.value || '0', 10))} />
                </Row>
              </div>

              {/* ── Ordered Params ── */}
              {screenMode === 'ordered' && (
                <div style={{ ...gridS(), marginTop: 10, paddingTop: 10, borderTop: '1px solid #1f1f1f' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.5, marginBottom: 4 }}>ORDERED (Bayer / Clustered-Dot)</div>
                  <Row label="Matrix">
                    <select style={selectS()} value={orderedP.matrix} onChange={e => setOrderedP(p => ({ ...p, matrix: e.target.value as any }))}>
                      <option value="bayer">bayer</option>
                      <option value="clustered_dot">clustered_dot</option>
                    </select>
                  </Row>
                  <Row label="Matrix Size">
                    <select style={selectS()} value={orderedP.matrix_size} onChange={e => setOrderedP(p => ({ ...p, matrix_size: parseInt(e.target.value, 10) as any }))}>
                      <option value={4}>4</option>
                      <option value={8}>8</option>
                      <option value={16}>16</option>
                      <option value={32}>32</option>
                    </select>
                  </Row>
                  <Row label="Strength">
                    <input style={inputS()} type="number" step="0.1" min="0.1" max="3.0" value={orderedP.strength} onChange={e => setOrderedP(p => ({ ...p, strength: parseFloat(e.target.value || '1') }))} />
                  </Row>
                  <Row label="Rotate (deg)">
                    <input style={inputS()} type="number" step="1" min="0" max="360" value={orderedP.rotate_degrees} onChange={e => setOrderedP(p => ({ ...p, rotate_degrees: parseFloat(e.target.value || '0') }))} />
                  </Row>
                  <Row label="Highlight Clip">
                    <input style={inputS()} type="number" step="0.01" min="0" max="0.1" value={orderedP.highlight_clip} onChange={e => setOrderedP(p => ({ ...p, highlight_clip: parseFloat(e.target.value || '0') }))} />
                  </Row>
                  <Row label="Shadow Clip">
                    <input style={inputS()} type="number" step="0.01" min="0" max="0.1" value={orderedP.shadow_clip} onChange={e => setOrderedP(p => ({ ...p, shadow_clip: parseFloat(e.target.value || '0') }))} />
                  </Row>
                </div>
              )}

              {/* ── Error Diffusion Params ── */}
              {screenMode === 'error_diffusion' && (
                <div style={{ ...gridS(), marginTop: 10, paddingTop: 10, borderTop: '1px solid #1f1f1f' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.5, marginBottom: 4 }}>ERROR DIFFUSION (Floyd-Steinberg family)</div>
                  <Row label="Kernel">
                    <select style={selectS()} value={edP.kernel} onChange={e => setEdP(p => ({ ...p, kernel: e.target.value as any }))}>
                      <option value="floyd_steinberg">floyd_steinberg</option>
                      <option value="cortex_judice_ninke">cortex_judice_ninke</option>
                      <option value="stucki">stucki</option>
                      <option value="atkinson">atkinson</option>
                    </select>
                  </Row>
                  <Row label="Serpentine">
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                      <input type="checkbox" checked={edP.serpentine} onChange={e => setEdP(p => ({ ...p, serpentine: e.target.checked }))} />
                      serpentine scanning
                    </label>
                  </Row>
                  <Row label="Strength">
                    <input style={inputS()} type="number" step="0.1" min="0.1" max="2.0" value={edP.strength} onChange={e => setEdP(p => ({ ...p, strength: parseFloat(e.target.value || '1') }))} />
                  </Row>
                  <Row label="Noise Enabled">
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                      <input type="checkbox" checked={edP.noise.enabled} onChange={e => setEdP(p => ({ ...p, noise: { ...p.noise, enabled: e.target.checked } }))} />
                      noise injection
                    </label>
                  </Row>
                  <Row label="Noise Amount">
                    <input style={inputS()} type="number" step="0.005" min="0" max="0.2" value={edP.noise.amount} onChange={e => setEdP(p => ({ ...p, noise: { ...p.noise, amount: parseFloat(e.target.value || '0') } }))} />
                  </Row>
                  <Row label="Edge Handling">
                    <select style={selectS()} value={edP.edge_handling} onChange={e => setEdP(p => ({ ...p, edge_handling: e.target.value as any }))}>
                      <option value="clamp">clamp</option>
                      <option value="wrap">wrap</option>
                      <option value="mirror">mirror</option>
                    </select>
                  </Row>
                  <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.5, marginBottom: 4, marginTop: 10 }}>QUANTIZATION (N-Level Output)</div>
                  <Row label="Levels">
                    <select style={selectS()} value={edP.quantization.levels} onChange={e => setEdP(p => ({ ...p, quantization: { ...p.quantization, levels: parseInt(e.target.value, 10) } }))}>
                      <option value="2">2 (binary)</option>
                      <option value="4">4</option>
                      <option value="8">8</option>
                      <option value="16">16</option>
                      <option value="32">32</option>
                      <option value="64">64</option>
                      <option value="256">256 (full 8-bit)</option>
                    </select>
                  </Row>
                  <Row label="Curve">
                    <select style={selectS()} value={edP.quantization.curve} onChange={e => setEdP(p => ({ ...p, quantization: { ...p.quantization, curve: e.target.value as 'linear' } }))}>
                      <option value="linear">linear</option>
                    </select>
                  </Row>
                </div>
              )}

              {/* ── Stochastic Params ── */}
              {screenMode === 'stochastic' && (
                <div style={{ ...gridS(), marginTop: 10, paddingTop: 10, borderTop: '1px solid #1f1f1f' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.5, marginBottom: 4 }}>STOCHASTIC (Blue-Noise Threshold)</div>
                  <Row label="Grain (px)">
                    <input style={inputS()} type="number" min="1" max="16" value={stochP.grain} onChange={e => setStochP(p => ({ ...p, grain: parseInt(e.target.value || '4', 10) }))} />
                  </Row>
                  <Row label="Threshold Jitter">
                    <input style={inputS()} type="number" step="0.01" min="0" max="0.3" value={stochP.threshold_jitter} onChange={e => setStochP(p => ({ ...p, threshold_jitter: parseFloat(e.target.value || '0.08') }))} />
                  </Row>
                  <Row label="Blue Noise">
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
                      <input type="checkbox" checked={stochP.blue_noise} onChange={e => setStochP(p => ({ ...p, blue_noise: e.target.checked }))} />
                      blue noise shaping
                    </label>
                  </Row>
                  <Row label="Highlight Protect">
                    <input style={inputS()} type="number" step="0.01" min="0" max="0.2" value={stochP.highlight_protect} onChange={e => setStochP(p => ({ ...p, highlight_protect: parseFloat(e.target.value || '0.05') }))} />
                  </Row>
                </div>
              )}
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
              <button style={btnS()} onClick={() => setShowCreate(false)}>Cancel</button>
              <button style={{ ...btnS(), background: '#0f1a0f' }} onClick={doCreate}>Create Spec</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Row / Badge ─────────────────────────────────────────────────

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ width: 130, fontSize: 11, fontWeight: 700, opacity: 0.7, flexShrink: 0 }}>{label}</div>
      <div style={{ flex: 1 }}>{children}</div>
    </div>
  );
}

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
  return { padding: '8px 10px', borderRadius: 10, border: '1px solid #333', background: '#0b0b0b', color: '#fff', fontSize: 12 };
}
function inputS(): React.CSSProperties {
  return { padding: '8px 10px', borderRadius: 10, border: '1px solid #333', background: '#0b0b0b', color: '#fff', width: '100%', fontSize: 12 };
}
function overlayS(): React.CSSProperties {
  return { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center' };
}
function modalBaseS(): React.CSSProperties {
  return { width: 'min(700px, 95%)', maxHeight: '85vh', overflowY: 'auto', borderRadius: 16, border: '1px solid #2a2a2a', background: '#0f0f0f', padding: 20 };
}
function preS(): React.CSSProperties {
  return { padding: 12, background: '#0b0b0b', border: '1px solid #1f1f1f', borderRadius: 10, fontSize: 11, fontFamily: 'monospace', overflow: 'auto', maxHeight: 400 };
}
function toastS(): React.CSSProperties {
  return { position: 'fixed', top: 16, right: 16, zIndex: 100, padding: '10px 18px', background: '#1a1a1a', border: '1px solid #333', borderRadius: 10, fontSize: 13, fontWeight: 700 };
}
function gridS(): React.CSSProperties {
  return { display: 'flex', flexDirection: 'column', gap: 10 };
}
