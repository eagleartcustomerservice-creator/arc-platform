'use client';

import { useState } from 'react';
import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface ColorGradingPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

type Zone = 'lift' | 'gamma' | 'gain';
const ZONES: { key: Zone; label: string }[] = [
  { key: 'lift', label: 'Lift (Shadows)' },
  { key: 'gamma', label: 'Gamma (Midtones)' },
  { key: 'gain', label: 'Gain (Highlights)' },
];

function getZone(params: Record<string, unknown> | undefined, zone: Zone): { r: number; g: number; b: number } {
  const z = params?.[zone] as { r?: number; g?: number; b?: number } | undefined;
  return {
    r: Number(z?.r ?? 0),
    g: Number(z?.g ?? 0),
    b: Number(z?.b ?? 0),
  };
}

function isZero(v: { r: number; g: number; b: number }): boolean {
  return v.r === 0 && v.g === 0 && v.b === 0;
}

export function ColorGradingPanel({ params, onChange }: ColorGradingPanelProps) {
  const [activeZone, setActiveZone] = useState<Zone>('lift');

  const lift = getZone(params, 'lift');
  const gamma = getZone(params, 'gamma');
  const gain = getZone(params, 'gain');

  const handleChange = (zone: Zone, channel: 'r' | 'g' | 'b', value: number) => {
    const current = { lift, gamma, gain };
    const updated = { ...current[zone], [channel]: value };
    const next = { ...current, [zone]: updated };

    // If all zones are zero, clear the op
    if (isZero(next.lift) && isZero(next.gamma) && isZero(next.gain)) {
      onChange(null);
      return;
    }

    onChange(next);
  };

  const handleReset = () => onChange(null);

  const active = activeZone === 'lift' ? lift : activeZone === 'gamma' ? gamma : gain;

  return (
    <PanelWrapper title="Color Grading" active={!!params}>
      <div className="mb-2 flex gap-1">
        {ZONES.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveZone(key)}
            className={`flex-1 rounded px-1 py-0.5 text-[10px] font-medium transition-colors ${
              activeZone === key
                ? 'bg-arc-accent text-white'
                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <RangeSlider
        label="Red"
        value={active.r}
        min={-1}
        max={1}
        step={0.01}
        defaultValue={0}
        onChange={(v) => handleChange(activeZone, 'r', v)}
        onReset={handleReset}
      />
      <RangeSlider
        label="Green"
        value={active.g}
        min={-1}
        max={1}
        step={0.01}
        defaultValue={0}
        onChange={(v) => handleChange(activeZone, 'g', v)}
        onReset={handleReset}
      />
      <RangeSlider
        label="Blue"
        value={active.b}
        min={-1}
        max={1}
        step={0.01}
        defaultValue={0}
        onChange={(v) => handleChange(activeZone, 'b', v)}
        onReset={handleReset}
      />
    </PanelWrapper>
  );
}
