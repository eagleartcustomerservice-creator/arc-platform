'use client';

import { useState } from 'react';
import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface ReplaceColorPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const num = parseInt(hex.replace('#', ''), 16);
  return { r: ((num >> 16) & 0xff) / 255, g: ((num >> 8) & 0xff) / 255, b: (num & 0xff) / 255 };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function ReplaceColorPanel({ params, onChange }: ReplaceColorPanelProps) {
  const src = params?.sourceColor as { r?: number; g?: number; b?: number } | undefined;
  const tgt = params?.targetColor as { r?: number; g?: number; b?: number } | undefined;
  const tolerance = (params?.tolerance as number) ?? 20;
  const feather = (params?.feather as number) ?? 10;
  const hueOnly = (params?.hueOnly as boolean) ?? false;

  const srcHex = rgbToHex(src?.r ?? 1, src?.g ?? 0, src?.b ?? 0);
  const tgtHex = rgbToHex(tgt?.r ?? 0, tgt?.g ?? 0, tgt?.b ?? 1);

  const update = (key: string, value: unknown) => {
    onChange({
      sourceColor: src ?? { r: 1, g: 0, b: 0 },
      targetColor: tgt ?? { r: 0, g: 0, b: 1 },
      tolerance,
      feather,
      hueOnly,
      ...params,
      [key]: value,
    });
  };

  return (
    <PanelWrapper title="Replace Color" active={!!params}>
      <div className="flex items-center gap-2 mb-1">
        <label className="text-[10px] text-arc-text-3 w-12">Source</label>
        <input
          type="color"
          value={srcHex}
          onChange={(e) => update('sourceColor', hexToRgb(e.target.value))}
          className="w-6 h-5 border border-arc-border-1 rounded cursor-pointer bg-transparent"
        />
        <span className="text-[9px] text-arc-text-3 font-mono">{srcHex}</span>
      </div>
      <div className="flex items-center gap-2 mb-1">
        <label className="text-[10px] text-arc-text-3 w-12">Target</label>
        <input
          type="color"
          value={tgtHex}
          onChange={(e) => update('targetColor', hexToRgb(e.target.value))}
          className="w-6 h-5 border border-arc-border-1 rounded cursor-pointer bg-transparent"
        />
        <span className="text-[9px] text-arc-text-3 font-mono">{tgtHex}</span>
      </div>
      <RangeSlider
        label="Tolerance"
        value={tolerance}
        min={0}
        max={100}
        defaultValue={20}
        onChange={(v) => update('tolerance', v)}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Feather"
        value={feather}
        min={0}
        max={50}
        defaultValue={10}
        onChange={(v) => update('feather', v)}
        onReset={() => onChange(null)}
      />
      <label className="flex items-center gap-2 text-[10px] text-arc-text-2 mt-1">
        <input
          type="checkbox"
          checked={hueOnly}
          onChange={(e) => update('hueOnly', e.target.checked)}
          className="accent-[var(--arc-gold-1)]"
        />
        Hue Only
      </label>
    </PanelWrapper>
  );
}
