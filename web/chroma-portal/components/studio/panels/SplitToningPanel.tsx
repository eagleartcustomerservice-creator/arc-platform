'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';
import { HueStrip } from './HueStrip';
import { hslToRgb, rgbToHsl } from '../../../lib/color/hslConvert';

interface SplitToningPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

function toColor(val: unknown, fallback: { r: number; g: number; b: number }): { r: number; g: number; b: number } {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    const c = val as Record<string, unknown>;
    return { r: Number(c.r ?? fallback.r), g: Number(c.g ?? fallback.g), b: Number(c.b ?? fallback.b) };
  }
  return fallback;
}

const SHADOW_DEFAULT = { r: 0.8, g: 0.6, b: 0.3 };
const HIGHLIGHT_DEFAULT = { r: 0.3, g: 0.5, b: 0.8 };

export function SplitToningPanel({ params, onChange }: SplitToningPanelProps) {
  const shadowColor = toColor(params?.shadowColor, SHADOW_DEFAULT);
  const shadowStrength = (params?.shadowStrength as number) ?? 0;
  const highlightColor = toColor(params?.highlightColor, HIGHLIGHT_DEFAULT);
  const highlightStrength = (params?.highlightStrength as number) ?? 0;
  const balance = (params?.balance as number) ?? 0;

  const shadowHsl = rgbToHsl(shadowColor.r, shadowColor.g, shadowColor.b);
  const highlightHsl = rgbToHsl(highlightColor.r, highlightColor.g, highlightColor.b);

  const update = (key: string, value: unknown) => {
    onChange({ ...params, [key]: value });
  };

  const updateShadowHsl = (h: number, s: number) => {
    const rgb = hslToRgb(h, s, 0.5);
    update('shadowColor', rgb);
  };

  const updateHighlightHsl = (h: number, s: number) => {
    const rgb = hslToRgb(h, s, 0.5);
    update('highlightColor', rgb);
  };

  return (
    <PanelWrapper title="Split Toning" active={!!params}>
      <div className="text-[10px] text-arc-text-3 mb-0.5 uppercase tracking-wider">Shadows</div>
      <RangeSlider
        label="Strength"
        value={shadowStrength}
        min={0}
        max={100}
        defaultValue={0}
        onChange={(v) => update('shadowStrength', v)}
      />
      <HueStrip
        hue={Math.round(shadowHsl.h)}
        saturation={shadowHsl.s}
        onChange={(h) => updateShadowHsl(h, shadowHsl.s || 1)}
        label="Shadow Hue"
      />
      <RangeSlider
        label="Saturation"
        value={Math.round(shadowHsl.s * 100)}
        min={0}
        max={100}
        defaultValue={100}
        onChange={(v) => updateShadowHsl(shadowHsl.h, v / 100)}
      />

      <div className="text-[10px] text-arc-text-3 mb-0.5 mt-2 uppercase tracking-wider">Highlights</div>
      <RangeSlider
        label="Strength"
        value={highlightStrength}
        min={0}
        max={100}
        defaultValue={0}
        onChange={(v) => update('highlightStrength', v)}
      />
      <HueStrip
        hue={Math.round(highlightHsl.h)}
        saturation={highlightHsl.s}
        onChange={(h) => updateHighlightHsl(h, highlightHsl.s || 1)}
        label="Highlight Hue"
      />
      <RangeSlider
        label="Saturation"
        value={Math.round(highlightHsl.s * 100)}
        min={0}
        max={100}
        defaultValue={100}
        onChange={(v) => updateHighlightHsl(highlightHsl.h, v / 100)}
      />

      <div className="mt-2" />
      <RangeSlider
        label="Balance"
        value={balance}
        min={-100}
        max={100}
        defaultValue={0}
        onChange={(v) => update('balance', v)}
      />
      <button
        className="w-full mt-2 px-2 py-1 text-[10px] text-arc-text-3 rounded border border-arc-border-1 hover:border-arc-text-3 hover:text-arc-text-1 transition-colors"
        onClick={() => onChange(null)}
      >
        Reset
      </button>
    </PanelWrapper>
  );
}
