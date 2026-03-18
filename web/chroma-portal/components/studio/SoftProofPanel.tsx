'use client';

import type { RenderingIntent } from '../../lib/color/SoftProofEngine';
import type { GamutWarnMode } from '../../lib/color/GamutWarning';

interface SoftProofPanelProps {
  enabled: boolean;
  onToggle: () => void;
  intent: RenderingIntent;
  onIntentChange: (intent: RenderingIntent) => void;
  profileName: string;
  availableProfiles: Array<{ ref: string; name: string }>;
  onProfileChange: (ref: string) => void;
  gamutWarning: boolean;
  onGamutWarningToggle: () => void;
  gamutWarnMode: GamutWarnMode;
  onGamutWarnModeChange: (mode: GamutWarnMode) => void;
  gamutWarnThreshold: number;
  onGamutWarnThresholdChange: (threshold: number) => void;
  gamutWarnOpacity: number;
  onGamutWarnOpacityChange: (opacity: number) => void;
}

const INTENTS: Array<{ value: RenderingIntent; label: string }> = [
  { value: 'perceptual', label: 'Perceptual' },
  { value: 'relative', label: 'Relative Colorimetric' },
  { value: 'saturation', label: 'Saturation' },
  { value: 'absolute', label: 'Absolute Colorimetric' },
];

const GAMUT_MODES: Array<{ value: GamutWarnMode; label: string }> = [
  { value: 'mask', label: 'Mask' },
  { value: 'heatmap', label: 'Heatmap' },
];

export function SoftProofPanel({
  enabled, onToggle, intent, onIntentChange,
  profileName, availableProfiles, onProfileChange,
  gamutWarning, onGamutWarningToggle,
  gamutWarnMode, onGamutWarnModeChange,
  gamutWarnThreshold, onGamutWarnThresholdChange,
  gamutWarnOpacity, onGamutWarnOpacityChange,
}: SoftProofPanelProps) {
  return (
    <div className="border-t border-arc-border-1 px-3 py-2 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-arc-text-3">
          Soft Proofing
        </span>
        <button
          type="button"
          onClick={onToggle}
          className={`px-2 py-0.5 text-[10px] rounded font-medium transition-colors ${
            enabled
              ? 'bg-arc-gold-1 text-arc-black'
              : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
          }`}
        >
          {enabled ? 'On' : 'Off'}
        </button>
      </div>

      {/* Profile selector */}
      <div className="space-y-0.5">
        <label className="text-[9px] uppercase text-arc-text-3 font-medium">Output Profile</label>
        <select
          value={profileName}
          onChange={(e) => {
            const profile = availableProfiles.find((p) => p.name === e.target.value);
            if (profile) onProfileChange(profile.ref);
          }}
          className="w-full bg-arc-bg-3 border border-arc-border-1 rounded px-1.5 py-0.5 text-[10px] text-arc-text-1"
        >
          {availableProfiles.map((p) => (
            <option key={p.ref} value={p.name}>{p.name}</option>
          ))}
        </select>
      </div>

      {/* Rendering intent */}
      <div className="space-y-0.5">
        <label className="text-[9px] uppercase text-arc-text-3 font-medium">Rendering Intent</label>
        <select
          value={intent}
          onChange={(e) => onIntentChange(e.target.value as RenderingIntent)}
          className="w-full bg-arc-bg-3 border border-arc-border-1 rounded px-1.5 py-0.5 text-[10px] text-arc-text-1"
        >
          {INTENTS.map((i) => (
            <option key={i.value} value={i.value}>{i.label}</option>
          ))}
        </select>
      </div>

      {/* Gamut warning */}
      <div className="space-y-1.5">
        <label
          className={`flex items-center gap-1.5 text-[10px] ${
            enabled ? 'text-arc-text-2' : 'text-arc-text-3 opacity-50'
          }`}
          title={enabled ? undefined : 'Enable Soft Proof to compute gamut warnings'}
        >
          <input
            type="checkbox"
            checked={gamutWarning}
            onChange={onGamutWarningToggle}
            disabled={!enabled}
            className="h-3 w-3 rounded accent-[var(--arc-gold-1)]"
          />
          Gamut Warning
        </label>

        {/* Gamut warning options (only shown when both soft proof + gamut warning are on) */}
        {enabled && gamutWarning && (
          <div className="pl-4 space-y-1.5">
            {/* Mode selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] uppercase text-arc-text-3 font-medium w-12">Mode</span>
              <div className="flex gap-0.5">
                {GAMUT_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => onGamutWarnModeChange(m.value)}
                    className={`px-1.5 py-0.5 text-[9px] rounded transition-colors ${
                      gamutWarnMode === m.value
                        ? 'bg-arc-gold-1 text-arc-black font-medium'
                        : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Threshold slider */}
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] uppercase text-arc-text-3 font-medium w-12">Thr</span>
              <input
                type="range"
                min="0.005"
                max="0.2"
                step="0.005"
                value={gamutWarnThreshold}
                onChange={(e) => onGamutWarnThresholdChange(parseFloat(e.target.value))}
                className="flex-1 h-1 accent-[var(--arc-gold-1)]"
              />
              <span className="text-[9px] text-arc-text-3 w-7 text-right">
                {(gamutWarnThreshold * 100).toFixed(0)}%
              </span>
            </div>

            {/* Opacity slider */}
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] uppercase text-arc-text-3 font-medium w-12">Opacity</span>
              <input
                type="range"
                min="0.1"
                max="1.0"
                step="0.05"
                value={gamutWarnOpacity}
                onChange={(e) => onGamutWarnOpacityChange(parseFloat(e.target.value))}
                className="flex-1 h-1 accent-[var(--arc-gold-1)]"
              />
              <span className="text-[9px] text-arc-text-3 w-7 text-right">
                {(gamutWarnOpacity * 100).toFixed(0)}%
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
