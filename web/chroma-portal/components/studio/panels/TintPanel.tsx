'use client';

import { useState } from 'react';
import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';
import { HueStrip } from './HueStrip';
import { hslToRgb, rgbToHsl } from '../../../lib/color/hslConvert';

interface TintPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

const PRESETS = [
  { label: 'Warm', color: [1.0, 0.85, 0.7] },
  { label: 'Cool', color: [0.7, 0.85, 1.0] },
  { label: 'Sepia', color: [1.0, 0.87, 0.68] },
  { label: 'Cyanotype', color: [0.4, 0.65, 0.9] },
] as const;

export function TintPanel({ params, onChange }: TintPanelProps) {
  const strength = (params?.strength as number) ?? 0;
  const color = (params?.color as { r: number; g: number; b: number }) ?? { r: 1, g: 0.9, b: 0.8 };
  const [activePreset, setActivePreset] = useState<string | null>(null);

  const hsl = rgbToHsl(color.r, color.g, color.b);

  const update = (key: string, value: unknown) => {
    onChange({ ...params, [key]: value });
  };

  const updateColorHsl = (h: number, s: number) => {
    setActivePreset(null);
    const rgb = hslToRgb(h, s, 0.5);
    update('color', rgb);
  };

  return (
    <PanelWrapper title="Tint" active={!!params}>
      <RangeSlider
        label="Strength"
        value={strength}
        min={0}
        max={100}
        defaultValue={0}
        onChange={(v) => update('strength', v)}
        onReset={() => onChange(null)}
      />
      <div className="flex gap-1 mt-1">
        {PRESETS.map((p) => (
          <button
            key={p.label}
            className={`flex-1 px-1 py-0.5 text-[10px] rounded border ${
              activePreset === p.label
                ? 'border-arc-gold-1 bg-arc-gold-1/20 text-arc-text-1'
                : 'border-arc-border-1 text-arc-text-3 hover:border-arc-text-3'
            }`}
            onClick={() => {
              setActivePreset(p.label);
              onChange({ strength: strength || 30, color: { r: p.color[0], g: p.color[1], b: p.color[2] } });
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <HueStrip
        hue={Math.round(hsl.h)}
        saturation={hsl.s}
        onChange={(h) => updateColorHsl(h, hsl.s || 1)}
      />
      <RangeSlider
        label="Saturation"
        value={Math.round(hsl.s * 100)}
        min={0}
        max={100}
        defaultValue={100}
        onChange={(v) => updateColorHsl(hsl.h, v / 100)}
      />
    </PanelWrapper>
  );
}
