'use client';

import { useCallback, useRef } from 'react';
import { hslToRgb } from '../../../lib/color/hslConvert';

interface HueStripProps {
  hue: number;
  saturation?: number;
  onChange: (hue: number) => void;
  label?: string;
}

const GRADIENT =
  'linear-gradient(to right, hsl(0 100% 50%), hsl(60 100% 50%), hsl(120 100% 50%), hsl(180 100% 50%), hsl(240 100% 50%), hsl(300 100% 50%), hsl(360 100% 50%))';

function hslCss(h: number, s: number, l: number) {
  return `hsl(${h} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}

export function HueStrip({ hue, saturation = 1, onChange, label = 'Hue' }: HueStripProps) {
  const barRef = useRef<HTMLDivElement>(null);

  const hueFromPointer = useCallback(
    (clientX: number) => {
      const bar = barRef.current;
      if (!bar) return;
      const rect = bar.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onChange(Math.round(ratio * 360));
    },
    [onChange],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      hueFromPointer(e.clientX);
    },
    [hueFromPointer],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (e.buttons === 0) return;
      hueFromPointer(e.clientX);
    },
    [hueFromPointer],
  );

  const thumbColor = hslCss(hue, saturation, 0.5);
  const swatchRgb = hslToRgb(hue, saturation, 0.5);
  const swatchCss = `rgb(${Math.round(swatchRgb.r * 255)}, ${Math.round(swatchRgb.g * 255)}, ${Math.round(swatchRgb.b * 255)})`;

  return (
    <div className="mb-1">
      <div className="flex items-center justify-between text-[10px] text-arc-text-3 mb-0.5">
        <div className="flex items-center gap-1">
          <span>{label}</span>
          <div
            className="w-3 h-3 rounded border border-arc-border-1"
            style={{ backgroundColor: swatchCss }}
          />
        </div>
        <span>{hue}°</span>
      </div>
      <div
        ref={barRef}
        className="relative h-5 rounded-[4px] cursor-crosshair touch-none select-none"
        style={{ background: GRADIENT }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
      >
        <div
          className="absolute top-[-2px] w-3 h-7 rounded-[3px] border-2 border-white shadow-md pointer-events-none -translate-x-1/2"
          style={{
            left: `${(hue / 360) * 100}%`,
            backgroundColor: thumbColor,
          }}
        />
      </div>
    </div>
  );
}
