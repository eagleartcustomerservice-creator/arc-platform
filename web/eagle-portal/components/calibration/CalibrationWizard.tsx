'use client';

import type { CalibrationState } from '../../hooks/useCalibrationSession';
import { SetupScreen } from './SetupScreen';
import { ScanScreen } from './ScanScreen';
import { ResultsScreen } from './ResultsScreen';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Material {
  material_id: string;
  name: string;
  substrate_surface?: string;
  category?: string;
}

interface CalibrationWizardProps {
  state: CalibrationState;
  materials: Material[];
  createSession: (materialId: string, gridSize: number) => Promise<void>;
  markPrinted: () => Promise<void>;
  importFile: (file: File) => Promise<void>;
  analyze: () => Promise<void>;
  applyCorrection: () => Promise<{ old_shifts: any; new_shifts: any } | null>;
  reset: () => void;
}

// ── Step config ───────────────────────────────────────────────────────────────

const STEPS = [
  { key: 'setup', label: 'Setup' },
  { key: 'scan', label: 'Scan' },
  { key: 'results', label: 'Results' },
] as const;

// ── Component ─────────────────────────────────────────────────────────────────

export function CalibrationWizard({
  state,
  materials,
  createSession,
  markPrinted,
  importFile,
  analyze,
  applyCorrection,
  reset,
}: CalibrationWizardProps) {
  const currentIdx = STEPS.findIndex((s) => s.key === state.step);

  return (
    <div className="space-y-6">
      {/* ── Step indicator ───────────────────────────────────── */}
      <nav aria-label="Calibration steps" className="flex items-center justify-center gap-0">
        {STEPS.map((step, i) => {
          const isPast = i < currentIdx;
          const isCurrent = i === currentIdx;
          const isFuture = i > currentIdx;

          return (
            <div key={step.key} className="flex items-center">
              {/* Connector line (before this step, except the first) */}
              {i > 0 && (
                <div
                  className={[
                    'w-12 sm:w-20 h-0.5 transition-colors',
                    isPast ? 'bg-green-500' : 'bg-arc-border-1',
                  ].join(' ')}
                />
              )}

              {/* Step circle + label */}
              <div className="flex flex-col items-center">
                <div
                  className={[
                    'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all',
                    isPast && 'bg-green-500 text-white',
                    isCurrent && 'bg-[#f77f00] text-white ring-4 ring-[#f77f00]/20 animate-pulse',
                    isFuture && 'bg-arc-bg-3 text-arc-text-3 border border-arc-border-1',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {isPast ? (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </div>
                <span
                  className={[
                    'mt-1.5 text-xs transition-colors',
                    isPast && 'text-green-400',
                    isCurrent && 'text-[#f77f00] font-bold',
                    isFuture && 'text-arc-text-3',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {step.label}
                </span>
              </div>
            </div>
          );
        })}
      </nav>

      {/* ── Error display ────────────────────────────────────── */}
      {state.error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-400">
          {state.error}
        </div>
      )}

      {/* ── Active screen ────────────────────────────────────── */}
      {state.step === 'setup' && (
        <SetupScreen
          materials={materials}
          state={state}
          createSession={createSession}
          markPrinted={markPrinted}
        />
      )}

      {state.step === 'scan' && (
        <ScanScreen
          state={state}
          importFile={importFile}
          analyze={analyze}
        />
      )}

      {state.step === 'results' && (
        <ResultsScreen
          state={state}
          applyCorrection={applyCorrection}
          reset={reset}
        />
      )}
    </div>
  );
}

export default CalibrationWizard;
