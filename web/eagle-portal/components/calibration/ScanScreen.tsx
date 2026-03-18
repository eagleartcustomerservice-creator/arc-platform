'use client';

import { useRef, useState, useCallback } from 'react';
import type { CalibrationState } from '../../hooks/useCalibrationSession';
import { PatchVerification } from './PatchVerification';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ScanScreenProps {
  state: CalibrationState;
  importFile: (file: File) => Promise<void>;
  analyze: () => Promise<void>;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function ScanScreen({ state, importFile, analyze }: ScanScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);

  const handleFile = useCallback(
    (file: File) => {
      setFileName(file.name);
      importFile(file);
    },
    [importFile],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) handleFile(file);
    },
    [handleFile],
  );

  const hasImport = state.importSamples && state.importSamples.length > 0;

  return (
    <div className="space-y-6">
      {/* ── Scan instructions ────────────────────────────────── */}
      <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
        <div className="px-4 py-3 border-b border-arc-border-1">
          <h3 className="text-sm font-semibold text-arc-text-1">Scan Instructions</h3>
        </div>
        <div className="px-4 py-4 space-y-2">
          <p className="text-xs text-arc-text-3 mb-3">
            Use a spectrophotometer (i1 Pro, X-Rite eXact, or similar) to measure the printed chart.
            Export the measurements as a CSV file.
          </p>
          <ol className="space-y-2 text-sm text-arc-text-2">
            <li className="flex items-start gap-2">
              <span className="shrink-0 font-semibold text-[#f77f00]">1.</span>
              <span>Place the printed (and pressed) calibration chart on a flat, well-lit surface.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="shrink-0 font-semibold text-[#f77f00]">2.</span>
              <span>Calibrate your spectrophotometer on the white reference tile.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="shrink-0 font-semibold text-[#f77f00]">3.</span>
              <span>Scan each patch row-by-row, left to right, top to bottom.</span>
            </li>
            <li className="flex items-start gap-2">
              <span className="shrink-0 font-semibold text-[#f77f00]">4.</span>
              <span>
                Export the measurements as a <strong>.csv</strong> file with columns:
                <code className="ml-1 px-1.5 py-0.5 rounded bg-arc-bg-1 text-[11px] font-mono text-arc-text-2">
                  patch_index, measured_l, measured_a, measured_b
                </code>
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="shrink-0 font-semibold text-[#f77f00]">5.</span>
              <span>Upload the CSV file below.</span>
            </li>
          </ol>
        </div>
      </section>

      {/* ── File upload zone ─────────────────────────────────── */}
      <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
        <div className="px-4 py-3 border-b border-arc-border-1">
          <h3 className="text-sm font-semibold text-arc-text-1">Upload Measurements</h3>
        </div>
        <div className="px-4 py-4">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={[
              'rounded-xl border-2 border-dashed p-8 text-center cursor-pointer transition-all',
              dragging
                ? 'border-[#f77f00] bg-[#f77f00]/5'
                : 'border-arc-border-2 hover:border-[#f77f00]/40 hover:bg-arc-bg-3/50',
            ].join(' ')}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleFile(file);
                  e.target.value = '';
                }
              }}
            />
            <svg className="mx-auto h-8 w-8 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
            </svg>
            <p className="mt-2 text-sm font-medium text-arc-text-1">
              Drop CSV here or <span className="text-[#f77f00]">browse</span>
            </p>
            <p className="mt-1 text-xs text-arc-text-3">
              Accepted: .csv (spectrophotometer export)
            </p>
          </div>

          {/* File info */}
          {fileName && (
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-arc-bg-1 border border-arc-border-1 px-3 py-2">
              <svg className="h-4 w-4 text-green-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-sm text-arc-text-2 truncate">{fileName}</span>
              {state.isLoading && (
                <span className="ml-auto h-4 w-4 animate-spin rounded-full border-2 border-[#f77f00] border-t-transparent shrink-0" />
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Patch verification (after import) ────────────────── */}
      {hasImport && (
        <section className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h3 className="text-sm font-semibold text-arc-text-1">Quick Visual Check</h3>
          </div>
          <div className="px-4 py-4">
            <PatchVerification samples={state.importSamples!} />
          </div>
        </section>
      )}

      {/* ── Confirm & Analyze button ─────────────────────────── */}
      {hasImport && (
        <button
          onClick={analyze}
          disabled={state.isLoading}
          className="w-full rounded-lg bg-[#f77f00] text-white font-semibold py-3 text-sm transition-colors hover:bg-[#f77f00]/90 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {state.isLoading ? 'Analyzing...' : 'Confirm & Analyze'}
        </button>
      )}
    </div>
  );
}

export default ScanScreen;
