// web/chroma-artist-portal/components/editor/ColorPanel.tsx
'use client';
import { useRef, useEffect, useCallback, useState } from 'react';
import type { HsbColor } from '@/hooks/useEditorState';
import { ColorManager } from '@arc/chroma-engine';

// ── Color math ────────────────────────────────────────────────────
export function hsbToRgb(h: number, s: number, b: number): [number, number, number] {
  s /= 100; b /= 100;
  const k = (n: number) => (n + h / 60) % 6;
  const f = (n: number) => b * (1 - s * Math.max(0, Math.min(k(n), 4 - k(n), 1)));
  return [Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255)];
}

export function hsbToHex(h: number, s: number, b: number): string {
  const [r, g, bl] = hsbToRgb(h, s, b);
  return '#' + [r, g, bl].map(v => v.toString(16).padStart(2, '0')).join('');
}

export function hexToHsb(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d + 6) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), max ? Math.round(d / max * 100) : 0, Math.round(max * 100)];
}

export function rgbaToHsb(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === rn) h = ((gn - bn) / delta) % 6;
    else if (max === gn) h = (bn - rn) / delta + 2;
    else h = (rn - gn) / delta + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : Math.round((delta / max) * 100);
  const bv = Math.round(max * 100);
  return [h, s, bv];
}

const _colorManager = new ColorManager();

export function hsbToCmyk(h: number, s: number, b: number): [number, number, number, number] {
  const [r, g, blue] = hsbToRgb(h, s, b);
  const { c, m, y, k } = _colorManager.rgbToCmyk({ r, g, b: blue });
  return [c, m, y, k];
}

export function cmykToHsb(c: number, m: number, y: number, k: number): [number, number, number] {
  const { r, g, b } = _colorManager.cmykToRgb({ c, m, y, k });
  const hex = '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  return hexToHsb(hex);
}

export type HarmonyType = 'complementary' | 'analogous' | 'triadic' | 'split-complementary' | 'square';

export function generateHarmony(h: number, s: number, b: number, type: HarmonyType): { h: number; s: number; b: number; a: number }[] {
  const wrap = (deg: number) => ((deg % 360) + 360) % 360;
  const base = { h, s, b, a: 100 };
  switch (type) {
    case 'complementary':
      return [base, { h: wrap(h + 180), s, b, a: 100 }];
    case 'analogous':
      return [-60, -30, 0, 30, 60].map(offset => ({ h: wrap(h + offset), s, b, a: 100 }));
    case 'triadic':
      return [0, 120, 240].map(offset => ({ h: wrap(h + offset), s, b, a: 100 }));
    case 'split-complementary':
      return [base, { h: wrap(h + 150), s, b, a: 100 }, { h: wrap(h + 210), s, b, a: 100 }];
    case 'square':
      return [0, 90, 180, 270].map(offset => ({ h: wrap(h + offset), s, b, a: 100 }));
  }
}

interface Props {
  color: HsbColor;
  swatches: string[];
  onChange: (c: HsbColor) => void;
  onAddSwatch: () => void;        // NOTE: () => void, not (hex: string) => void
  onRemoveSwatch: (i: number) => void;
  isSoftProof?: boolean;
  onToggleSoftProof?: () => void;
}

interface TrackSliderProps {
  title: string;
  value: number;
  min: number;
  max: number;
  gradient: string;
  onChange: (v: number) => void;
}

function TrackSlider({ title, value, min, max, gradient, onChange }: TrackSliderProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[0.6rem] text-arc-text-3 w-3 shrink-0 uppercase">{title[0]}</span>
      <div className="relative flex-1 h-3 flex items-center">
        <div className="absolute inset-0 rounded-full" style={{ background: gradient }} />
        <input
          type="range" title={title} min={min} max={max} value={value}
          onChange={e => onChange(Number(e.target.value))}
          className="relative w-full h-3 appearance-none bg-transparent cursor-pointer
            [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4
            [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full
            [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2
            [&::-webkit-slider-thumb]:border-[#444] [&::-webkit-slider-thumb]:shadow-sm"
        />
      </div>
      <span className="text-[0.6rem] text-arc-text-2 w-7 text-right tabular-nums">{value}</span>
    </div>
  );
}

export function ColorPanel({ color, swatches, onChange, onAddSwatch, onRemoveSwatch, isSoftProof, onToggleSoftProof }: Props) {
  const wheelRef = useRef<HTMLCanvasElement>(null);
  const { h, s, b, a } = color;
  const hex = hsbToHex(h, s, b);

  // Draw HSB wheel
  useEffect(() => {
    const canvas = wheelRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cx = canvas.width / 2, cy = canvas.height / 2, r = cx - 2;

    // Hue ring
    for (let angle = 0; angle < 360; angle++) {
      const start = (angle - 1) * Math.PI / 180;
      const end = (angle + 1) * Math.PI / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.fillStyle = `hsl(${angle},80%,55%)`;
      ctx.fill();
    }

    // Dark inner circle (background)
    const innerR = r * 0.62;
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fillStyle = '#161616';
    ctx.fill();

    // Draw SB square inside wheel
    const sqR = innerR * 0.88;
    const sqX = cx - sqR, sqY = cy - sqR, sqW = sqR * 2;
    const imgData = ctx.createImageData(Math.ceil(sqW), Math.ceil(sqW));
    for (let py = 0; py < sqW; py++) {
      for (let px = 0; px < sqW; px++) {
        const sv = (px / sqW) * 100;
        const bv = (1 - py / sqW) * 100;
        const [rr, gg, bb] = hsbToRgb(h, sv, bv);
        const idx = (py * Math.ceil(sqW) + px) * 4;
        imgData.data[idx] = rr; imgData.data[idx+1] = gg; imgData.data[idx+2] = bb; imgData.data[idx+3] = 255;
      }
    }
    ctx.putImageData(imgData, sqX, sqY);

    // Cursor on SB square
    const dotX = sqX + (s / 100) * sqW;
    const dotY = sqY + (1 - b / 100) * sqW;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 5, 0, Math.PI * 2);
    ctx.strokeStyle = b > 50 ? '#000' : '#fff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [h, s, b]);

  const handleWheelClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = wheelRef.current!;
    const rect = canvas.getBoundingClientRect();
    const cx = canvas.width / 2, cy = canvas.height / 2;
    const r = cx - 2;
    const innerR = r * 0.62;
    const sqR = innerR * 0.88;
    const px = (e.clientX - rect.left) * (canvas.width / rect.width);
    const py = (e.clientY - rect.top) * (canvas.height / rect.height);
    const dx = px - cx, dy = py - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist > innerR) {
      // Clicked hue ring
      const angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      onChange({ ...color, h: Math.round(angle) });
    } else if (Math.abs(dx) <= sqR && Math.abs(dy) <= sqR) {
      // Clicked SB square
      const newS = Math.round(((px - (cx - sqR)) / (sqR * 2)) * 100);
      const newB = Math.round((1 - (py - (cy - sqR)) / (sqR * 2)) * 100);
      onChange({ ...color, s: Math.max(0, Math.min(100, newS)), b: Math.max(0, Math.min(100, newB)) });
    }
  }, [color, onChange]);

  const [mode, setMode] = useState<'hsb' | 'cmyk'>('hsb');
  const [harmonyType, setHarmonyType] = useState<HarmonyType>('complementary');
  const harmonyColors = generateHarmony(h, s, b, harmonyType);
  const [cmykC, cmykM, cmykY, cmykK] = hsbToCmyk(h, s, b);

  const hueGrad = `linear-gradient(to right, hsl(0,80%,55%), hsl(60,80%,55%), hsl(120,80%,55%), hsl(180,80%,55%), hsl(240,80%,55%), hsl(300,80%,55%), hsl(360,80%,55%))`;
  const satGrad = `linear-gradient(to right, hsl(${h},0%,${b / 2 + 25}%), hsl(${h},80%,${b / 2 + 25}%))`;
  const briGrad = `linear-gradient(to right, #000, hsl(${h},80%,50%))`;
  const alphaGrad = `linear-gradient(to right, transparent, ${hex})`;

  return (
    <div className="p-3 space-y-3">
      {/* HSB Wheel */}
      <canvas
        ref={wheelRef}
        width={152}
        height={152}
        onClick={handleWheelClick}
        className="w-full aspect-square cursor-crosshair rounded"
      />

      {/* Mode tabs */}
      <div className="flex border-b border-arc-border-1 mb-1">
        {(['hsb', 'cmyk'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setMode(tab)}
            className={[
              'flex-1 py-1 text-[0.6rem] uppercase tracking-wide transition-colors',
              mode === tab
                ? 'text-[#67e8f9] border-b-2 border-[#67e8f9]'
                : 'text-arc-text-3 hover:text-arc-text-1',
            ].join(' ')}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Sliders */}
      <div className="space-y-2">
        {mode === 'hsb' ? (
          <>
            <TrackSlider title="Hue" value={h} min={0} max={360} gradient={hueGrad}
              onChange={v => onChange({ ...color, h: v })} />
            <TrackSlider title="Saturation" value={s} min={0} max={100} gradient={satGrad}
              onChange={v => onChange({ ...color, s: v })} />
            <TrackSlider title="Brightness" value={b} min={0} max={100} gradient={briGrad}
              onChange={v => onChange({ ...color, b: v })} />
            <TrackSlider title="Alpha" value={a} min={0} max={100} gradient={alphaGrad}
              onChange={v => onChange({ ...color, a: v })} />
          </>
        ) : (
          <>
            <TrackSlider title="Cyan" value={cmykC} min={0} max={100}
              gradient="linear-gradient(to right, #ffffff, #00ffff)"
              onChange={v => { const [nh,ns,nb] = cmykToHsb(v, cmykM, cmykY, cmykK); onChange({ ...color, h: nh, s: ns, b: nb }); }} />
            <TrackSlider title="Magenta" value={cmykM} min={0} max={100}
              gradient="linear-gradient(to right, #ffffff, #ff00ff)"
              onChange={v => { const [nh,ns,nb] = cmykToHsb(cmykC, v, cmykY, cmykK); onChange({ ...color, h: nh, s: ns, b: nb }); }} />
            <TrackSlider title="Yellow" value={cmykY} min={0} max={100}
              gradient="linear-gradient(to right, #ffffff, #ffff00)"
              onChange={v => { const [nh,ns,nb] = cmykToHsb(cmykC, cmykM, v, cmykK); onChange({ ...color, h: nh, s: ns, b: nb }); }} />
            <TrackSlider title="Key (Black)" value={cmykK} min={0} max={100}
              gradient="linear-gradient(to right, #ffffff, #000000)"
              onChange={v => { const [nh,ns,nb] = cmykToHsb(cmykC, cmykM, cmykY, v); onChange({ ...color, h: nh, s: ns, b: nb }); }} />
          </>
        )}
      </div>

      {/* Hex input */}
      <div className="flex items-center gap-2">
        <div className="w-6 h-6 rounded border border-arc-border-1 shrink-0" style={{ background: hex }} />
        <input
          type="text"
          defaultValue={hex}
          key={hex}
          onBlur={e => {
            const val = e.target.value;
            if (/^#[0-9a-f]{6}$/i.test(val)) {
              const [nh, ns, nb] = hexToHsb(val.toLowerCase());
              onChange({ ...color, h: nh, s: ns, b: nb });
            }
          }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          className="flex-1 bg-arc-bg-2 border border-arc-border-1 rounded px-2 py-1 text-[0.65rem] font-mono text-arc-text-1 focus:outline-none focus:border-[#67e8f9]/60 uppercase"
        />
      </div>

      {/* Swatches */}
      <div>
        <p className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide mb-1.5">Swatches</p>
        <div className="flex flex-wrap gap-1.5">
          {swatches.map((sw, i) => (
            <button
              key={`${sw}-${i}`}
              title={sw}
              onClick={() => { const [nh, ns, nb] = hexToHsb(sw); onChange({ ...color, h: nh, s: ns, b: nb }); }}
              onContextMenu={e => { e.preventDefault(); onRemoveSwatch(i); }}
              className="w-5 h-5 rounded border border-arc-border-1 hover:scale-110 transition-transform"
              style={{ background: sw }}
            />
          ))}
          <button
            title="Add current color"
            onClick={() => onAddSwatch()}
            className="w-5 h-5 rounded border border-dashed border-arc-border-2 flex items-center justify-center text-arc-text-3 hover:text-arc-text-1 hover:border-arc-border-1 text-xs transition-colors"
          >
            +
          </button>
        </div>
        <p className="text-[0.55rem] text-arc-text-3 mt-1">Right-click swatch to remove</p>
      </div>

      {/* Harmony */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide">Harmony</p>
          <select
            value={harmonyType}
            onChange={e => setHarmonyType(e.target.value as HarmonyType)}
            className="text-[0.55rem] bg-arc-bg-2 border border-arc-border-1 rounded px-1 py-0.5 text-arc-text-2 focus:outline-none"
          >
            {(['complementary', 'analogous', 'triadic', 'split-complementary', 'square'] as HarmonyType[]).map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <div className="flex gap-1">
          {harmonyColors.map((c, i) => (
            <button
              key={i}
              title={hsbToHex(c.h, c.s, c.b)}
              onClick={() => onChange({ ...color, h: c.h, s: c.s, b: c.b })}
              className="flex-1 h-5 rounded border border-arc-border-1 hover:scale-105 transition-transform"
              style={{ background: hsbToHex(c.h, c.s, c.b) }}
            />
          ))}
        </div>
      </div>

      {/* Soft Proof */}
      {onToggleSoftProof !== undefined && (
        <button
          title="Soft Proof"
          onClick={onToggleSoftProof}
          className={[
            'w-full py-1 text-[0.6rem] rounded border transition-colors',
            isSoftProof
              ? 'border-[#67e8f9]/60 text-[#67e8f9] bg-[#67e8f9]/10'
              : 'border-arc-border-1 text-arc-text-3 hover:text-arc-text-1',
          ].join(' ')}
        >
          Soft Proof {isSoftProof ? 'ON' : 'OFF'}
        </button>
      )}
    </div>
  );
}
