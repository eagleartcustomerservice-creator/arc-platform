'use client';

import { InkDensityBars } from './InkDensityBars';
import { PressProfileCard } from './PressProfileCard';

interface PressProfile {
  press_temp_f: number;
  press_time_seconds: number;
  press_pressure: string;
  cooling_time_seconds: number;
}

interface InkDensityProfile {
  cyan_limit: number;
  magenta_limit: number;
  yellow_limit: number;
  black_limit: number;
  light_cyan_limit: number;
  light_magenta_limit: number;
  total_ink_limit: number;
  shadow_threshold: number;
  shadow_compression: number;
}

interface StccData {
  active: boolean;
  delta_r: number;
  delta_g: number;
  delta_b: number;
}

interface SublimationControlsProps {
  mirrorEnabled: boolean;
  onMirrorChange: (enabled: boolean) => void;
  pressProfile: PressProfile | null;
  inkDensity: InkDensityProfile | null;
  stcc?: StccData | null;
}

export function SublimationControls({
  mirrorEnabled,
  onMirrorChange,
  pressProfile,
  inkDensity,
  stcc,
}: SublimationControlsProps) {
  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-arc-border-1">
        <h3 className="text-sm font-semibold text-arc-text-1">Sublimation Controls</h3>
      </div>

      <div className="px-4 py-4 space-y-5">
        {/* Mirror toggle + STCC badge row */}
        <div className="flex items-center justify-between gap-4">
          {/* Mirror toggle */}
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={mirrorEnabled}
              onChange={(e) => onMirrorChange(e.target.checked)}
              className="accent-arc-gold-1 w-4 h-4"
            />
            <span className="text-sm text-arc-text-2">Mirror image</span>
          </label>

          {/* STCC badge */}
          {stcc != null && (
            <div className="flex items-center gap-2">
              <span
                className={[
                  'inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded-full border',
                  stcc.active
                    ? 'bg-arc-success/15 text-arc-success border-arc-success/30'
                    : 'bg-arc-text-3/15 text-arc-text-3 border-arc-text-3/30',
                ].join(' ')}
              >
                STCC {stcc.active ? 'Active' : 'Inactive'}
              </span>
              {stcc.active && (
                <span className="text-[11px] text-arc-text-3 tabular-nums">
                  ΔR&nbsp;{stcc.delta_r > 0 ? '+' : ''}{stcc.delta_r}&nbsp;
                  ΔG&nbsp;{stcc.delta_g > 0 ? '+' : ''}{stcc.delta_g}&nbsp;
                  ΔB&nbsp;{stcc.delta_b > 0 ? '+' : ''}{stcc.delta_b}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Ink density bars */}
        <div>
          <p className="text-[11px] uppercase tracking-wider text-arc-text-3 mb-2">
            Ink Density
          </p>
          <InkDensityBars inkDensity={inkDensity} />
        </div>

        {/* Press profile */}
        <div>
          <p className="text-[11px] uppercase tracking-wider text-arc-text-3 mb-2">
            Press Profile
          </p>
          <PressProfileCard pressProfile={pressProfile} />
        </div>
      </div>
    </div>
  );
}
