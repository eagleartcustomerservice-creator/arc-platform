'use client';

import { useState } from 'react';
import type { CalibrationResult } from '../../lib/calibration/CalibrationSolver';

type WizardStep = 'select' | 'detect' | 'review' | 'done';

interface CalibrationWizardProps {
  onClose: () => void;
  onApply: (correctionMatrix: number[]) => void;
  onDetect: (region: { x: number; y: number; w: number; h: number }) => CalibrationResult | null;
}

export function CalibrationWizard({ onClose, onApply, onDetect }: CalibrationWizardProps) {
  const [step, setStep] = useState<WizardStep>('select');
  const [result, setResult] = useState<CalibrationResult | null>(null);
  const [region, setRegion] = useState({ x: 100, y: 100, w: 400, h: 300 });

  const handleDetect = () => {
    const res = onDetect(region);
    if (res) {
      setResult(res);
      setStep('review');
    }
  };

  const handleApply = () => {
    if (result) {
      onApply(result.correctionMatrix);
      setStep('done');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="w-[480px] rounded-lg border border-arc-border-1 bg-arc-bg-1 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-arc-border-1 px-5 py-3">
          <h2 className="text-sm font-semibold text-arc-text-1">Color Checker Calibration</h2>
          <button type="button" onClick={onClose} className="text-arc-text-3 hover:text-arc-text-1">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-5">
          {step === 'select' && (
            <div className="space-y-4">
              <p className="text-xs text-arc-text-2">
                Select the region containing the ColorChecker target. The detector will find the 24-patch grid automatically.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {(['x', 'y', 'w', 'h'] as const).map((key) => (
                  <div key={key} className="space-y-0.5">
                    <label className="text-[10px] uppercase text-arc-text-3 font-medium">{key}</label>
                    <input
                      type="number"
                      value={region[key]}
                      onChange={(e) => setRegion({ ...region, [key]: Number(e.target.value) })}
                      className="w-full px-2 py-1 text-xs bg-arc-bg-3 border border-arc-border-1 rounded text-arc-text-1 tabular-nums"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => { setStep('detect'); handleDetect(); }}
                className="w-full py-2 bg-arc-gold-1 text-arc-black text-xs font-semibold rounded"
              >
                Detect Patches
              </button>
            </div>
          )}

          {step === 'detect' && (
            <div className="flex items-center justify-center py-8">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-arc-border-2 border-t-arc-gold-1" />
              <span className="ml-3 text-xs text-arc-text-2">Detecting patches...</span>
            </div>
          )}

          {step === 'review' && result && (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className={`text-2xl font-bold tabular-nums ${
                  result.avgDeltaE < 2 ? 'text-arc-success' : result.avgDeltaE < 5 ? 'text-yellow-400' : 'text-arc-danger'
                }`}>
                  {result.avgDeltaE.toFixed(2)}
                </div>
                <div className="text-xs text-arc-text-2">
                  <div>Average deltaE</div>
                  <div className="text-arc-text-3">Max: {result.maxDeltaE.toFixed(2)}</div>
                </div>
              </div>

              <div className="max-h-[200px] overflow-y-auto space-y-0.5">
                {result.patchDeltaEs.map((p) => (
                  <div key={p.name} className="flex items-center justify-between text-[10px]">
                    <span className="text-arc-text-2">{p.name}</span>
                    <span className={`tabular-nums ${
                      p.deltaE < 2 ? 'text-arc-success' : p.deltaE < 5 ? 'text-yellow-400' : 'text-arc-danger'
                    }`}>
                      {p.deltaE.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('select')}
                  className="flex-1 py-1.5 bg-arc-bg-3 text-arc-text-2 text-xs rounded"
                >
                  Re-detect
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  className="flex-1 py-1.5 bg-arc-gold-1 text-arc-black text-xs font-semibold rounded"
                >
                  Apply Calibration
                </button>
              </div>
            </div>
          )}

          {step === 'done' && (
            <div className="flex flex-col items-center py-6 gap-3">
              <div className="h-10 w-10 rounded-full bg-arc-success/20 flex items-center justify-center">
                <svg className="h-5 w-5 text-arc-success" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="text-xs text-arc-text-2">Calibration applied as an adjustment layer</p>
              <button type="button" onClick={onClose} className="px-4 py-1.5 bg-arc-bg-3 text-xs text-arc-text-2 rounded">
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
