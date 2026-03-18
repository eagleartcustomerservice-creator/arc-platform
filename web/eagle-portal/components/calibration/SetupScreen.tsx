'use client';

import { useState } from 'react';
import type { CalibrationState } from '../../hooks/useCalibrationSession';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Material {
  material_id: string;
  name: string;
  substrate_surface?: string;
  category?: string;
}

interface SetupScreenProps {
  materials: Material[];
  state: CalibrationState;
  createSession: (materialId: string, gridSize: number) => Promise<void>;
  markPrinted: () => Promise<void>;
}

// ── Grid-size cards ───────────────────────────────────────────────────────────

const GRID_OPTIONS = [
  { size: 5, label: 'Standard', patches: 125, scanTime: '~3 min' },
  { size: 7, label: 'Detailed', patches: 343, scanTime: '~6 min' },
  { size: 9, label: 'Precision', patches: 729, scanTime: '~12 min' },
] as const;

// ── LAB-to-RGB approximation ──────────────────────────────────────────────────

function labToRgb(L: number, a: number, b: number): string {
  const r = Math.round(Math.min(255, Math.max(0, (L / 100) * 255 + a * 1.5)));
  const g = Math.round(Math.min(255, Math.max(0, (L / 100) * 255 - a * 0.75)));
  const bCh = Math.round(Math.min(255, Math.max(0, (L / 100) * 255 - b * 1.2)));
  return `rgb(${r}, ${g}, ${bCh})`;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function SetupScreen({ materials, state, createSession, markPrinted }: SetupScreenProps) {
  const [selectedMaterial, setSelectedMaterial] = useState(state.materialId || '');
  const [selectedGrid, setSelectedGrid] = useState(state.gridSize || 7);
  const hasSession = !!state.sessionId;

  const handleCreate = () => {
    if (!selectedMaterial || !selectedGrid) return;
    createSession(selectedMaterial, selectedGrid);
  };

  return (
    <div className="space-y-6">
      {/* ── Step 1: Material ──────────────────────────────────── */}
      <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
        <div className="px-4 py-3 border-b border-arc-border-1">
          <h3 className="text-sm font-semibold text-arc-text-1">1. Choose Your Substrate</h3>
        </div>
        <div className="px-4 py-4">
          <p className="text-xs text-arc-text-3 mb-2">
            Select the material you will be calibrating. Each material has unique color behavior,
            so calibration must be done per substrate.
          </p>
          <select
            value={selectedMaterial}
            onChange={(e) => setSelectedMaterial(e.target.value)}
            disabled={hasSession}
            className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 text-sm px-3 py-2 focus:outline-none focus:border-[#f77f00] disabled:opacity-50"
          >
            <option value="">Select a material...</option>
            {materials.map((m) => (
              <option key={m.material_id} value={m.material_id}>
                {m.name}{m.substrate_surface ? ` (${m.substrate_surface})` : ''}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* ── Step 2: Grid size ────────────────────────────────── */}
      <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
        <div className="px-4 py-3 border-b border-arc-border-1">
          <h3 className="text-sm font-semibold text-arc-text-1">2. Choose Grid Density</h3>
        </div>
        <div className="px-4 py-4">
          <p className="text-xs text-arc-text-3 mb-3">
            More patches means more accuracy, but longer scan times. Standard is fine for routine
            checks; Precision is best for initial setup or after major changes.
          </p>
          <div className="grid grid-cols-3 gap-3">
            {GRID_OPTIONS.map((opt) => {
              const isSelected = selectedGrid === opt.size;
              return (
                <button
                  key={opt.size}
                  onClick={() => !hasSession && setSelectedGrid(opt.size)}
                  disabled={hasSession}
                  className={[
                    'rounded-lg border p-3 text-center transition-all',
                    isSelected
                      ? 'border-[#f77f00] bg-[#f77f00]/10 ring-1 ring-[#f77f00]/30'
                      : 'border-arc-border-1 bg-arc-bg-1 hover:border-[#f77f00]/40',
                    hasSession ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
                  ].join(' ')}
                >
                  <p className={`text-sm font-semibold ${isSelected ? 'text-[#f77f00]' : 'text-arc-text-1'}`}>
                    {opt.label}
                  </p>
                  <p className="text-lg font-display font-bold text-arc-text-1 tabular-nums">
                    {opt.size}&times;{opt.size}&times;{opt.size}
                  </p>
                  <p className="text-[11px] text-arc-text-3 tabular-nums">
                    {opt.patches} patches &middot; {opt.scanTime}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Create Session button ────────────────────────────── */}
      {!hasSession && (
        <button
          onClick={handleCreate}
          disabled={!selectedMaterial || !selectedGrid || state.isLoading}
          className="w-full rounded-lg bg-[#f77f00] text-white font-semibold py-3 text-sm transition-colors hover:bg-[#f77f00]/90 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {state.isLoading ? 'Creating Session...' : 'Create Calibration Session'}
        </button>
      )}

      {/* ── Chart preview (after session created) ────────────── */}
      {hasSession && state.chart && (
        <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-arc-text-1">3. Review Patch Chart</h3>
            <a
              href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(state.chart, null, 2))}`}
              download={`calibration-chart-${state.sessionId}.json`}
              className="text-xs text-[#f77f00] hover:underline"
            >
              Download Chart JSON
            </a>
          </div>
          <div className="px-4 py-4">
            <p className="text-xs text-arc-text-3 mb-3">
              Below is a preview of the color patches that will be printed. Each square represents
              a target color in CIE LAB space.
            </p>
            <div
              className="inline-grid gap-px"
              style={{
                gridTemplateColumns: `repeat(${selectedGrid * selectedGrid}, 1fr)`,
              }}
            >
              {(Array.isArray(state.chart.patches) ? state.chart.patches : []).map(
                (p: { patch_index: number; target_l: number; target_a: number; target_b: number }) => (
                  <div
                    key={p.patch_index}
                    className="w-3 h-3 sm:w-4 sm:h-4 rounded-sm"
                    style={{ backgroundColor: labToRgb(p.target_l, p.target_a, p.target_b) }}
                    title={`Patch #${p.patch_index}: L=${p.target_l.toFixed(1)} a=${p.target_a.toFixed(1)} b=${p.target_b.toFixed(1)}`}
                  />
                ),
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Print instructions (after session created) ────────── */}
      {hasSession && (
        <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h3 className="text-sm font-semibold text-arc-text-1">4. Print the Chart</h3>
          </div>
          <div className="px-4 py-4 space-y-2">
            <p className="text-xs text-arc-text-3 mb-3">
              Follow these steps carefully to get the best calibration results:
            </p>
            <ol className="space-y-2 text-sm text-arc-text-2">
              <li className="flex items-start gap-2">
                <span className="shrink-0 text-green-400">1.</span>
                <span>Load the selected substrate material into your printer.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="shrink-0 text-green-400">2.</span>
                <span>Print the calibration chart at your standard production settings (same DPI, ink limits, and color profile).</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="shrink-0 text-green-400">3.</span>
                <span>If sublimating: press the chart onto the substrate using your normal press profile (temperature, dwell, pressure).</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="shrink-0 text-green-400">4.</span>
                <span>Allow the print to cool completely before scanning.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="shrink-0 text-green-400">5.</span>
                <span>Once printed and cooled, click &quot;Mark as Printed&quot; below to proceed to scanning.</span>
              </li>
            </ol>
          </div>
        </section>
      )}

      {/* ── Mark as Printed button ───────────────────────────── */}
      {hasSession && (
        <button
          onClick={markPrinted}
          disabled={state.isLoading}
          className="w-full rounded-lg bg-[#f77f00] text-white font-semibold py-3 text-sm transition-colors hover:bg-[#f77f00]/90 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {state.isLoading ? 'Updating...' : 'Mark as Printed \u2192 Continue to Scan'}
        </button>
      )}
    </div>
  );
}

export default SetupScreen;
