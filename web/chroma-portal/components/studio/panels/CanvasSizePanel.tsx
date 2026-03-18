'use client';

import { useState, useEffect, useRef } from 'react';
import { PanelWrapper } from './PanelWrapper';

interface CanvasSizePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
  imageWidth: number;
  imageHeight: number;
}

type Anchor = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';
type SizeUnit = 'px' | 'in' | 'cm';

const ANCHOR_GRID: Anchor[][] = [
  ['tl', 'tc', 'tr'],
  ['ml', 'mc', 'mr'],
  ['bl', 'bc', 'br'],
];

const DEFAULT_DPI = 300;

function pxToUnit(px: number, unit: SizeUnit, dpi: number): number {
  if (unit === 'in') return px / dpi;
  if (unit === 'cm') return (px / dpi) * 2.54;
  return px;
}

function unitToPx(val: number, unit: SizeUnit, dpi: number): number {
  if (unit === 'in') return Math.round(val * dpi);
  if (unit === 'cm') return Math.round((val / 2.54) * dpi);
  return Math.round(val);
}

function unitStep(unit: SizeUnit): number {
  if (unit === 'px') return 1;
  return 0.01;
}

function formatUnit(px: number, unit: SizeUnit, dpi: number): string {
  const v = pxToUnit(px, unit, dpi);
  if (unit === 'px') return String(Math.round(v));
  return v.toFixed(2);
}

export function CanvasSizePanel({ params, onChange, imageWidth, imageHeight }: CanvasSizePanelProps) {
  const srcW = imageWidth || 1;
  const srcH = imageHeight || 1;

  // Track committed values locally so they persist across parent re-renders.
  // Only fall back to params/srcW when no local committed value exists yet.
  const committedW = useRef<number | null>(null);
  const committedH = useRef<number | null>(null);

  const targetW = committedW.current ?? (params?.width as number) ?? srcW;
  const targetH = committedH.current ?? (params?.height as number) ?? srcH;
  const anchor = (params?.anchor as Anchor) ?? 'mc';
  const fillColor = (params?.fillColor as string) ?? 'transparent';
  const dpi = (params?.dpi as number) ?? DEFAULT_DPI;

  const [unit, setUnit] = useState<SizeUnit>('px');
  const [localW, setLocalW] = useState(formatUnit(targetW, unit, dpi));
  const [localH, setLocalH] = useState(formatUnit(targetH, unit, dpi));
  const [localDpi, setLocalDpi] = useState(String(dpi));

  // Only sync from params when they come from an external source (e.g. undo, reset)
  // — not during active editing
  const wRef = useRef<HTMLInputElement>(null);
  const hRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const wFocused = wRef.current === document.activeElement;
    const hFocused = hRef.current === document.activeElement;
    if (!wFocused) setLocalW(formatUnit(targetW, unit, dpi));
    if (!hFocused) setLocalH(formatUnit(targetH, unit, dpi));
  }, [targetW, targetH, unit, dpi]);

  const emit = (w: number, h: number, a: Anchor, fill: string, d: number = dpi) => {
    // Persist committed values in refs so they survive parent re-renders
    committedW.current = w;
    committedH.current = h;
    const isDefault = w === srcW && h === srcH;
    onChange(isDefault ? null : { width: w, height: h, anchor: a, fillColor: fill, dpi: d });
  };

  const handleWidthCommit = () => {
    const raw = parseFloat(localW) || pxToUnit(srcW, unit, dpi);
    const w = Math.max(1, Math.min(65535, unitToPx(raw, unit, dpi)));
    emit(w, targetH, anchor, fillColor);
  };

  const handleHeightCommit = () => {
    const raw = parseFloat(localH) || pxToUnit(srcH, unit, dpi);
    const h = Math.max(1, Math.min(65535, unitToPx(raw, unit, dpi)));
    emit(targetW, h, anchor, fillColor);
  };

  const handleDpiCommit = () => {
    const d = Math.max(1, Math.min(9999, parseInt(localDpi, 10) || DEFAULT_DPI));
    emit(targetW, targetH, anchor, fillColor, d);
  };

  const handleUnitChange = (u: SizeUnit) => {
    setUnit(u);
    setLocalW(formatUnit(targetW, u, dpi));
    setLocalH(formatUnit(targetH, u, dpi));
  };

  const FILL_OPTIONS = [
    { label: 'Transparent', value: 'transparent' },
    { label: 'White', value: '#ffffff' },
    { label: 'Black', value: '#000000' },
    { label: '50% Gray', value: '#808080' },
  ];

  const inputCls = 'w-full px-2 py-1 text-xs bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 tabular-nums focus:border-arc-gold-1 focus:outline-none';
  const selectCls = 'px-1.5 py-1 text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none';

  const deltaW = targetW - srcW;
  const deltaH = targetH - srcH;
  const unitLabel = unit === 'px' ? 'px' : unit === 'in' ? 'in' : 'cm';

  return (
    <PanelWrapper title="Canvas Size" active={!!params}>
      <div className="text-[10px] text-arc-text-3 mb-2">
        Current: {srcW} × {srcH} px
        {unit !== 'px' && (
          <span> ({formatUnit(srcW, unit, dpi)} × {formatUnit(srcH, unit, dpi)} {unitLabel})</span>
        )}
      </div>

      {/* Unit selector + DPI */}
      <div className="flex items-center gap-2 mb-2">
        <select
          value={unit}
          onChange={(e) => handleUnitChange(e.target.value as SizeUnit)}
          className={selectCls}
        >
          <option value="px">Pixels</option>
          <option value="in">Inches</option>
          <option value="cm">Centimeters</option>
        </select>
        {unit !== 'px' && (
          <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
            <span>DPI</span>
            <input
              type="number"
              min={1}
              max={9999}
              step={1}
              value={localDpi}
              onChange={(e) => setLocalDpi(e.target.value)}
              onBlur={handleDpiCommit}
              onKeyDown={(e) => e.key === 'Enter' && handleDpiCommit()}
              className="w-14 px-1.5 py-1 text-xs bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 tabular-nums focus:border-arc-gold-1 focus:outline-none"
            />
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-0.5">
          <label className="text-[10px] uppercase text-arc-text-3 font-medium">Width {unitLabel}</label>
          <input
            ref={wRef}
            type="number"
            min={unit === 'px' ? 1 : 0.01}
            max={unit === 'px' ? 65535 : pxToUnit(65535, unit, dpi)}
            step={unitStep(unit)}
            value={localW}
            onChange={(e) => setLocalW(e.target.value)}
            onBlur={handleWidthCommit}
            onKeyDown={(e) => e.key === 'Enter' && handleWidthCommit()}
            className={inputCls}
          />
        </div>
        <div className="space-y-0.5">
          <label className="text-[10px] uppercase text-arc-text-3 font-medium">Height {unitLabel}</label>
          <input
            ref={hRef}
            type="number"
            min={unit === 'px' ? 1 : 0.01}
            max={unit === 'px' ? 65535 : pxToUnit(65535, unit, dpi)}
            step={unitStep(unit)}
            value={localH}
            onChange={(e) => setLocalH(e.target.value)}
            onBlur={handleHeightCommit}
            onKeyDown={(e) => e.key === 'Enter' && handleHeightCommit()}
            className={inputCls}
          />
        </div>
      </div>

      {params && (
        <div className="text-[10px] text-arc-text-3 mt-1">
          Delta: {deltaW >= 0 ? '+' : ''}{deltaW} × {deltaH >= 0 ? '+' : ''}{deltaH} px
        </div>
      )}

      {/* Anchor grid */}
      <div className="mt-2 flex flex-col items-center">
        <div className="text-[10px] uppercase text-arc-text-3 font-medium mb-1">Anchor</div>
        <div className="inline-grid grid-cols-3 gap-0.5">
          {ANCHOR_GRID.map((row) =>
            row.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => emit(targetW, targetH, a, fillColor)}
                className={`w-5 h-5 rounded-sm border transition-colors ${
                  anchor === a
                    ? 'bg-arc-gold-1 border-arc-gold-1'
                    : 'bg-arc-bg-3 border-arc-border-1 hover:border-arc-text-3'
                }`}
                title={a}
              >
                {anchor === a && (
                  <span className="block w-2 h-2 mx-auto rounded-full bg-arc-black" />
                )}
              </button>
            ))
          )}
        </div>
      </div>

      {/* Fill color */}
      <div className="mt-2">
        <div className="text-[10px] uppercase text-arc-text-3 font-medium mb-1">Fill</div>
        <div className="flex gap-1">
          {FILL_OPTIONS.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => emit(targetW, targetH, anchor, f.value)}
              className={`flex-1 px-1 py-0.5 text-[10px] rounded border transition-colors ${
                fillColor === f.value
                  ? 'border-arc-gold-1 bg-arc-gold-1/20 text-arc-text-1'
                  : 'border-arc-border-1 text-arc-text-3 hover:border-arc-text-3'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {params && (
        <button
          type="button"
          onClick={() => { committedW.current = null; committedH.current = null; onChange(null); }}
          className="w-full text-center text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors mt-2"
        >
          Reset
        </button>
      )}
    </PanelWrapper>
  );
}
