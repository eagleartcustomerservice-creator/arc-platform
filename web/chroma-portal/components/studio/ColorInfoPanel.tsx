'use client';

import type { ColorSample } from '../../lib/color/Eyedropper';

interface ColorInfoPanelProps {
  sample: ColorSample | null;
  x: number;
  y: number;
}

export function ColorInfoPanel({ sample, x, y }: ColorInfoPanelProps) {
  if (!sample) return null;

  return (
    <div
      className="pointer-events-none fixed z-40 rounded border border-arc-border-1 bg-arc-bg-1/95 px-2.5 py-2 shadow-lg backdrop-blur-sm"
      style={{ left: x + 20, top: y + 20 }}
    >
      {/* Color swatch */}
      <div className="flex items-center gap-2 mb-1.5">
        <div
          className="h-6 w-6 rounded border border-arc-border-1"
          style={{ backgroundColor: sample.hex }}
        />
        <span className="text-xs font-mono font-semibold text-arc-text-1 uppercase">
          {sample.hex}
        </span>
      </div>

      <div className="space-y-0.5 text-[10px] text-arc-text-2 font-mono">
        <div>
          <span className="text-arc-text-3">sRGB</span>{' '}
          {Math.round(sample.srgb.r * 255)}, {Math.round(sample.srgb.g * 255)}, {Math.round(sample.srgb.b * 255)}
        </div>
        <div>
          <span className="text-arc-text-3">Lab</span>{' '}
          {sample.lab.l.toFixed(1)}, {sample.lab.a.toFixed(1)}, {sample.lab.b.toFixed(1)}
        </div>
        <div>
          <span className="text-arc-text-3">HSB</span>{' '}
          {sample.hsb.h}, {sample.hsb.s}%, {sample.hsb.b}%
        </div>
      </div>
    </div>
  );
}
