'use client';

import { useState } from 'react';
import { PanelWrapper } from './PanelWrapper';

interface CropPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

const CROP_PRESETS = [
  { label: 'Free', value: 'free' },
  { label: '1:1', value: '1:1' },
  { label: '4:3', value: '4:3' },
  { label: '3:2', value: '3:2' },
  { label: '16:9', value: '16:9' },
  { label: '5:4', value: '5:4' },
] as const;

export function CropPanel({ params, onChange }: CropPanelProps) {
  const mode = (params?.mode as string) ?? 'free';
  const rectRaw = (
    params?.rect_norm
    ?? params?.rect
    ?? ((params?.x != null || params?.y != null || params?.w != null || params?.h != null)
      ? { x: params?.x, y: params?.y, w: params?.w, h: params?.h }
      : undefined)
  ) as { x?: unknown; y?: unknown; w?: unknown; h?: unknown } | undefined;
  const rect = rectRaw ? {
    x: Number(rectRaw.x ?? 0),
    y: Number(rectRaw.y ?? 0),
    w: Number(rectRaw.w ?? 1),
    h: Number(rectRaw.h ?? 1),
  } : {
    x: 0,
    y: 0,
    w: 1,
    h: 1,
  };

  const [activePreset, setActivePreset] = useState(mode);

  const handlePreset = (preset: string) => {
    setActivePreset(preset);
    onChange({ mode: preset, rect_norm: rect });
  };

  return (
    <PanelWrapper title="Crop" active={!!params}>
      <div className="flex flex-wrap gap-1 mb-3">
        {CROP_PRESETS.map((p) => (
          <button
            key={p.value}
            type="button"
            onClick={() => handlePreset(p.value)}
            className={`px-2 py-0.5 text-[10px] rounded-[var(--arc-radius-pill)] font-medium transition-colors ${
              activePreset === p.value
                ? 'bg-arc-gold-1 text-arc-black'
                : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(['x', 'y', 'w', 'h'] as const).map((key) => (
          <div key={key} className="space-y-0.5">
            <label className="text-[10px] uppercase text-arc-text-3 font-medium">{key}</label>
            <input
              type="number"
              min={0}
              max={1}
              step={0.01}
              value={rect[key]}
              onChange={(e) => {
                const val = Math.max(0, Math.min(1, parseFloat(e.target.value) || 0));
                onChange({ mode: activePreset, rect_norm: { ...rect, [key]: val } });
              }}
              className="w-full px-2 py-1 text-xs bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 tabular-nums focus:border-arc-gold-1 focus:outline-none"
            />
          </div>
        ))}
      </div>

      {params && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="w-full text-center text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors mt-2"
        >
          Clear Crop
        </button>
      )}
    </PanelWrapper>
  );
}
