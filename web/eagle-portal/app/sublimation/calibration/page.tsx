'use client';

import { useState, useEffect } from 'react';
import { configureApi, api } from '@arc/shared/lib/api-client';
import { CalibrationWizard } from '../../../components/calibration/CalibrationWizard';
import { useCalibrationSession } from '../../../hooks/useCalibrationSession';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

// ── Types ─────────────────────────────────────────────────────────────────────

interface Material {
  material_id: string;
  name: string;
  substrate_surface?: string;
  category?: string;
}

interface SessionRow {
  session_id: string;
  created_at: string;
  material_name?: string;
  grid_size: number;
  avg_delta_e: number | null;
  status: string;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function deBadgeClass(de: number | null): string {
  if (de == null) return 'text-arc-text-3';
  if (de < 2.0) return 'text-green-400';
  if (de < 3.0) return 'text-yellow-400';
  return 'text-red-400';
}

function statusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'chart_generated':
      return { label: 'Chart Ready', className: 'bg-blue-500/15 text-blue-400 border-blue-500/30' };
    case 'printed':
    case 'pending_scan':
      return { label: 'Pending Scan', className: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30' };
    case 'analyzed':
      return { label: 'Analyzed', className: 'bg-green-500/15 text-green-400 border-green-500/30' };
    case 'correction_applied':
      return { label: 'Applied', className: 'bg-[#f77f00]/15 text-[#f77f00] border-[#f77f00]/30' };
    default:
      return { label: status, className: 'bg-arc-text-3/15 text-arc-text-3 border-arc-text-3/30' };
  }
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CalibrationPage() {
  const { state, createSession, markPrinted, importFile, analyze, applyCorrection, reset } =
    useCalibrationSession();

  const [materials, setMaterials] = useState<Material[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loadingMaterials, setLoadingMaterials] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(true);

  // Fetch materials on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.eagleSublimation.listMaterials();
        if (!cancelled && res?.ok) {
          setMaterials(res.materials ?? res.data ?? []);
        }
      } catch {
        // Silently ignore — user can still type material IDs manually
      } finally {
        if (!cancelled) setLoadingMaterials(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Fetch session history on mount and after step changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.eagleCalibration.listSessions();
        if (!cancelled && res?.ok) {
          setSessions(res.sessions ?? res.data ?? []);
        }
      } catch {
        // Non-fatal
      } finally {
        if (!cancelled) setLoadingSessions(false);
      }
    })();
    return () => { cancelled = true; };
  }, [state.step]);

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* ── Header ────────────────────────────────────────────── */}
      <div>
        <h1 className="text-xl font-display font-bold text-arc-text-1 tracking-tight">
          STCC Calibration
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Guided color calibration for sublimation substrates
        </p>
      </div>

      {/* ── Wizard ────────────────────────────────────────────── */}
      <CalibrationWizard
        state={state}
        materials={loadingMaterials ? [] : materials}
        createSession={createSession}
        markPrinted={markPrinted}
        importFile={importFile}
        analyze={analyze}
        applyCorrection={applyCorrection}
        reset={reset}
      />

      {/* ── Session History ───────────────────────────────────── */}
      <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
        <div className="px-4 py-3 border-b border-arc-border-1">
          <h2 className="text-sm font-semibold text-arc-text-1">Session History</h2>
        </div>

        {loadingSessions ? (
          <div className="px-4 py-6 text-center">
            <span className="h-5 w-5 inline-block animate-spin rounded-full border-2 border-[#f77f00] border-t-transparent" />
            <p className="text-xs text-arc-text-3 mt-2">Loading sessions...</p>
          </div>
        ) : sessions.length === 0 ? (
          <div className="px-4 py-6 text-center">
            <p className="text-sm text-arc-text-3">No calibration sessions yet. Create one above to get started.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-arc-bg-1 text-arc-text-3">
                  <th className="px-3 py-2 text-left">Date</th>
                  <th className="px-3 py-2 text-left">Material</th>
                  <th className="px-3 py-2 text-center">Grid</th>
                  <th className="px-3 py-2 text-right">Avg {'\u0394'}E</th>
                  <th className="px-3 py-2 text-center">Status</th>
                  <th className="px-3 py-2 text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => {
                  const badge = statusBadge(s.status);
                  return (
                    <tr key={s.session_id} className="border-t border-arc-border-1/50 hover:bg-arc-bg-3/30">
                      <td className="px-3 py-2 text-arc-text-2 whitespace-nowrap">
                        {new Date(s.created_at).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-2 text-arc-text-2">
                        {s.material_name ?? 'Unknown'}
                      </td>
                      <td className="px-3 py-2 text-center tabular-nums text-arc-text-3">
                        {s.grid_size}&sup3;
                      </td>
                      <td className={`px-3 py-2 text-right tabular-nums font-semibold ${deBadgeClass(s.avg_delta_e)}`}>
                        {s.avg_delta_e != null ? s.avg_delta_e.toFixed(2) : '\u2014'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full border ${badge.className}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <button
                          className="text-[#f77f00] text-xs hover:underline"
                          onClick={() => {
                            // Future: navigate to session detail view
                            window.alert(`Session: ${s.session_id}`);
                          }}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
