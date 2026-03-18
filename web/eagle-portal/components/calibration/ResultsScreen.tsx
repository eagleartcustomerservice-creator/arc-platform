'use client';

import { useState, useMemo } from 'react';
import type { CalibrationState } from '../../hooks/useCalibrationSession';
import { DeltaEHeatmap } from './DeltaEHeatmap';
import { DriftVector } from './DriftVector';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ResultsScreenProps {
  state: CalibrationState;
  applyCorrection: () => Promise<{ old_shifts: any; new_shifts: any } | null>;
  reset: () => void;
}

interface AnalysisPatch {
  patch_index: number;
  target_l: number;
  target_a: number;
  target_b: number;
  measured_l: number;
  measured_a: number;
  measured_b: number;
  delta_e: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function avgDeBadge(avg: number): { text: string; className: string } {
  if (avg < 2.0) return { text: 'Excellent', className: 'bg-green-500/15 text-green-400 border-green-500/30' };
  if (avg < 3.0) return { text: 'Acceptable', className: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30' };
  return { text: 'Needs Correction', className: 'bg-red-500/15 text-red-400 border-red-500/30' };
}

function passFail(de: number, tolerance = 3.0): boolean {
  return de <= tolerance;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ResultsScreen({ state, applyCorrection, reset }: ResultsScreenProps) {
  const [showDetails, setShowDetails] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [sortField, setSortField] = useState<'patch_index' | 'delta_e'>('patch_index');
  const [sortAsc, setSortAsc] = useState(true);

  const analysis = state.analysis;
  if (!analysis) return null;

  const patches: AnalysisPatch[] = analysis.patches ?? [];
  const avgDe: number = analysis.avg_delta_e ?? 0;
  const maxDe: number = analysis.max_delta_e ?? 0;
  const drift = analysis.drift ?? { dL: 0, dA: 0, dB: 0 };
  const tolerance = analysis.tolerance ?? 3.0;

  const passCount = patches.filter((p) => passFail(p.delta_e, tolerance)).length;
  const totalCount = patches.length;
  const badge = avgDeBadge(avgDe);

  // Sorted patches for the table
  const sortedPatches = useMemo(() => {
    const sorted = [...patches].sort((a, b) => {
      const aVal = sortField === 'delta_e' ? a.delta_e : a.patch_index;
      const bVal = sortField === 'delta_e' ? b.delta_e : b.patch_index;
      return sortAsc ? aVal - bVal : bVal - aVal;
    });
    return showAllRows ? sorted : sorted.slice(0, 50);
  }, [patches, sortField, sortAsc, showAllRows]);

  const handleSort = (field: 'patch_index' | 'delta_e') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const handleApply = async () => {
    const result = await applyCorrection();
    if (!result) return;
    const msg =
      `Apply color correction?\n\n` +
      `Old shifts: dL=${result.old_shifts?.dL ?? 0}, dA=${result.old_shifts?.dA ?? 0}, dB=${result.old_shifts?.dB ?? 0}\n` +
      `New shifts: dL=${result.new_shifts?.dL ?? 0}, dA=${result.new_shifts?.dA ?? 0}, dB=${result.new_shifts?.dB ?? 0}`;
    if (!window.confirm(msg)) return;
    // Correction already applied by the hook — show success
    window.alert('Correction applied successfully. Your press profile has been updated.');
  };

  const handleDiscard = () => {
    if (!window.confirm('Discard this calibration session? This cannot be undone.')) return;
    reset();
  };

  return (
    <div className="space-y-6">
      {/* ── Summary section ──────────────────────────────────── */}
      <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
        <div className="px-4 py-3 border-b border-arc-border-1">
          <h3 className="text-sm font-semibold text-arc-text-1">Analysis Summary</h3>
        </div>
        <div className="px-4 py-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {/* Avg Delta-E */}
            <div className="bg-arc-bg-1 border border-arc-border-1 rounded-lg p-3 text-center">
              <p className="text-2xl font-display font-bold tabular-nums text-arc-text-1">
                {avgDe.toFixed(2)}
              </p>
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mt-0.5">Avg {'\u0394'}E</p>
              <span className={`inline-flex items-center mt-1.5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full border ${badge.className}`}>
                {badge.text}
              </span>
            </div>

            {/* Max Delta-E */}
            <div className="bg-arc-bg-1 border border-arc-border-1 rounded-lg p-3 text-center">
              <p className="text-2xl font-display font-bold tabular-nums text-arc-text-1">
                {maxDe.toFixed(2)}
              </p>
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mt-0.5">Max {'\u0394'}E</p>
            </div>

            {/* Pass/Fail ratio */}
            <div className="bg-arc-bg-1 border border-arc-border-1 rounded-lg p-3 text-center">
              <p className="text-2xl font-display font-bold tabular-nums text-arc-text-1">
                {passCount}/{totalCount}
              </p>
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mt-0.5">Within Tolerance</p>
            </div>

            {/* Drift summary */}
            <div className="bg-arc-bg-1 border border-arc-border-1 rounded-lg p-3 text-center">
              <p className="text-sm text-arc-text-2 leading-snug mt-1">
                {driftSummary(drift)}
              </p>
              <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mt-1">Drift</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Delta-E Heatmap ──────────────────────────────────── */}
      {patches.length > 0 && (
        <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h3 className="text-sm font-semibold text-arc-text-1">{'\u0394'}E Heatmap</h3>
          </div>
          <div className="px-4 py-4 overflow-x-auto">
            <DeltaEHeatmap patches={patches} gridSize={state.gridSize} />
          </div>
        </section>
      )}

      {/* ── Collapsible detailed analysis ────────────────────── */}
      <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
        <button
          onClick={() => setShowDetails(!showDetails)}
          className="w-full px-4 py-3 border-b border-arc-border-1 flex items-center justify-between hover:bg-arc-bg-3/50 transition-colors"
        >
          <h3 className="text-sm font-semibold text-arc-text-1">Detailed Analysis</h3>
          <span className="text-arc-text-3 text-xs">
            {showDetails ? 'Hide' : 'Show'} {'\u25BE'}
          </span>
        </button>

        {showDetails && (
          <div className="px-4 py-4 space-y-6">
            {/* Drift Vector */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">
                Drift Direction
              </h4>
              <DriftVector drift={drift} />
            </div>

            {/* Per-patch data table */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">
                Per-Patch Data
              </h4>
              <div className="overflow-x-auto rounded-lg border border-arc-border-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-arc-bg-1 text-arc-text-3">
                      <th
                        className="px-2 py-2 text-left cursor-pointer hover:text-arc-text-1"
                        onClick={() => handleSort('patch_index')}
                      >
                        Patch {sortField === 'patch_index' ? (sortAsc ? '\u25B2' : '\u25BC') : ''}
                      </th>
                      <th className="px-2 py-2 text-right">Target L</th>
                      <th className="px-2 py-2 text-right">Target a</th>
                      <th className="px-2 py-2 text-right">Target b</th>
                      <th className="px-2 py-2 text-right">Meas L</th>
                      <th className="px-2 py-2 text-right">Meas a</th>
                      <th className="px-2 py-2 text-right">Meas b</th>
                      <th
                        className="px-2 py-2 text-right cursor-pointer hover:text-arc-text-1"
                        onClick={() => handleSort('delta_e')}
                      >
                        {'\u0394'}E {sortField === 'delta_e' ? (sortAsc ? '\u25B2' : '\u25BC') : ''}
                      </th>
                      <th className="px-2 py-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedPatches.map((p) => {
                      const pass = passFail(p.delta_e, tolerance);
                      return (
                        <tr key={p.patch_index} className="border-t border-arc-border-1/50 hover:bg-arc-bg-3/30">
                          <td className="px-2 py-1.5 tabular-nums text-arc-text-2">#{p.patch_index}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-arc-text-3">{p.target_l.toFixed(1)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-arc-text-3">{p.target_a.toFixed(1)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-arc-text-3">{p.target_b.toFixed(1)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-arc-text-3">{p.measured_l.toFixed(1)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-arc-text-3">{p.measured_a.toFixed(1)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-arc-text-3">{p.measured_b.toFixed(1)}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums font-semibold text-arc-text-1">{p.delta_e.toFixed(2)}</td>
                          <td className="px-2 py-1.5 text-center">
                            <span className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold rounded-full border ${
                              pass
                                ? 'bg-green-500/15 text-green-400 border-green-500/30'
                                : 'bg-red-500/15 text-red-400 border-red-500/30'
                            }`}>
                              {pass ? 'Pass' : 'Fail'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {!showAllRows && patches.length > 50 && (
                <button
                  onClick={() => setShowAllRows(true)}
                  className="mt-2 text-xs text-[#f77f00] hover:underline"
                >
                  Show all {patches.length} patches
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ── Action buttons ───────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={handleApply}
          disabled={state.isLoading}
          className="flex-1 rounded-lg bg-[#f77f00] text-white font-semibold py-3 text-sm transition-colors hover:bg-[#f77f00]/90 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {state.isLoading ? 'Applying...' : 'Apply Correction'}
        </button>

        <button
          onClick={reset}
          className="flex-1 rounded-lg border border-arc-border-1 bg-arc-bg-2 text-arc-text-2 font-semibold py-3 text-sm transition-colors hover:bg-arc-bg-3"
        >
          Save Without Applying
        </button>

        <button
          onClick={handleDiscard}
          className="flex-1 rounded-lg text-red-400 font-semibold py-3 text-sm transition-colors hover:bg-red-500/10"
        >
          Discard
        </button>
      </div>
    </div>
  );
}

// ── Drift summary helper ──────────────────────────────────────────────────────

function driftSummary(drift: { dL: number; dA: number; dB: number }): string {
  const parts: string[] = [];
  if (Math.abs(drift.dA) > 0.1) parts.push(drift.dA > 0 ? 'Warmer' : 'Cooler');
  if (Math.abs(drift.dL) > 0.1) parts.push(drift.dL > 0 ? 'Lighter' : 'Darker');
  if (parts.length === 0) return 'Minimal drift';
  return parts.join(', ');
}

export default ResultsScreen;
