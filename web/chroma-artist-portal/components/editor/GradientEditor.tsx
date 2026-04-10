// web/chroma-artist-portal/components/editor/GradientEditor.tsx
'use client';
import { useState } from 'react';

export interface GradientParams {
  width: number;
  height: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  colorA: [number, number, number, number]; // RGBA 0–255
  colorB: [number, number, number, number];
}

export function rasterizeGradient(params: GradientParams): Uint8Array {
  const { width, height, startX, startY, endX, endY, colorA, colorB } = params;
  const pixels = new Uint8Array(width * height * 4);

  const dx = endX - startX;
  const dy = endY - startY;
  const lenSq = dx * dx + dy * dy;

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let t = 0;
      if (lenSq > 0) {
        const proj = ((px - startX) * dx + (py - startY) * dy) / lenSq;
        t = Math.max(0, Math.min(1, proj));
      }
      const idx = (py * width + px) * 4;
      pixels[idx]     = Math.round(colorA[0] + (colorB[0] - colorA[0]) * t);
      pixels[idx + 1] = Math.round(colorA[1] + (colorB[1] - colorA[1]) * t);
      pixels[idx + 2] = Math.round(colorA[2] + (colorB[2] - colorA[2]) * t);
      pixels[idx + 3] = Math.round(colorA[3] + (colorB[3] - colorA[3]) * t);
    }
  }
  return pixels;
}

function hexToRgba(hex: string): [number, number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b, 255];
}

interface Props {
  width: number;
  height: number;
  onRasterize: (pixels: Uint8Array) => void;
}

export function GradientEditor({ width, height, onRasterize }: Props) {
  const [colorA, setColorA] = useState('#000000');
  const [colorB, setColorB] = useState('#ffffff');
  const [angle, setAngle] = useState(0);

  const handleApply = () => {
    const rad = (angle * Math.PI) / 180;
    const cx = width / 2, cy = height / 2;
    const halfLen = Math.sqrt(width * width + height * height) / 2;
    const startX = cx - Math.cos(rad) * halfLen;
    const startY = cy - Math.sin(rad) * halfLen;
    const endX   = cx + Math.cos(rad) * halfLen;
    const endY   = cy + Math.sin(rad) * halfLen;

    const pixels = rasterizeGradient({
      width, height, startX, startY, endX, endY,
      colorA: hexToRgba(colorA),
      colorB: hexToRgba(colorB),
    });
    onRasterize(pixels);
  };

  return (
    <div className="p-3 space-y-3">
      <div className="flex items-center gap-3">
        <label className="flex flex-col items-center gap-1">
          <span className="text-[0.55rem] text-arc-text-3 uppercase">Start</span>
          <input
            type="color"
            title="Color stop A"
            value={colorA}
            onChange={e => setColorA(e.target.value)}
            className="w-8 h-8 rounded border border-arc-border-1 cursor-pointer"
          />
        </label>

        <div
          className="flex-1 h-8 rounded border border-arc-border-1"
          style={{ background: `linear-gradient(${angle}deg, ${colorA}, ${colorB})` }}
        />

        <label className="flex flex-col items-center gap-1">
          <span className="text-[0.55rem] text-arc-text-3 uppercase">End</span>
          <input
            type="color"
            title="Color stop B"
            value={colorB}
            onChange={e => setColorB(e.target.value)}
            className="w-8 h-8 rounded border border-arc-border-1 cursor-pointer"
          />
        </label>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-12 shrink-0">Angle</span>
        <input
          type="range" min={0} max={360} value={angle}
          onChange={e => setAngle(Number(e.target.value))}
          className="flex-1 accent-[#67e8f9] h-1"
        />
        <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">{angle}°</span>
      </div>

      <button
        onClick={handleApply}
        className="w-full py-1.5 text-[0.7rem] text-arc-text-1 bg-[#67e8f9]/10 border border-[#67e8f9]/30 rounded hover:bg-[#67e8f9]/20 transition-colors"
      >
        Apply Gradient
      </button>
    </div>
  );
}
