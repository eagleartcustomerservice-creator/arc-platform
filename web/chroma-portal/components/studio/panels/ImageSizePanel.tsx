'use client';

import { useState, useEffect } from 'react';
import { PanelWrapper } from './PanelWrapper';

interface ImageSizePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
  imageWidth: number;
  imageHeight: number;
}

type SizeUnit = 'px' | 'percent' | 'in' | 'cm';

const DEFAULT_DPI = 300;

function pxToUnit(px: number, unit: SizeUnit, dpi: number, srcPx: number): number {
  if (unit === 'percent') return (px / srcPx) * 100;
  if (unit === 'in') return px / dpi;
  if (unit === 'cm') return (px / dpi) * 2.54;
  return px;
}

function unitToPx(val: number, unit: SizeUnit, dpi: number, srcPx: number): number {
  if (unit === 'percent') return Math.round(srcPx * val / 100);
  if (unit === 'in') return Math.round(val * dpi);
  if (unit === 'cm') return Math.round((val / 2.54) * dpi);
  return Math.round(val);
}

function unitStep(unit: SizeUnit): number {
  if (unit === 'px') return 1;
  if (unit === 'percent') return 1;
  return 0.01;
}

function formatVal(px: number, unit: SizeUnit, dpi: number, srcPx: number): string {
  const v = pxToUnit(px, unit, dpi, srcPx);
  if (unit === 'px' || unit === 'percent') return String(Math.round(v));
  return v.toFixed(2);
}

function unitSuffix(unit: SizeUnit): string {
  if (unit === 'percent') return '%';
  if (unit === 'in') return 'in';
  if (unit === 'cm') return 'cm';
  return 'px';
}

export function ImageSizePanel({ params, onChange, imageWidth, imageHeight }: ImageSizePanelProps) {
  const srcW = imageWidth || 1;
  const srcH = imageHeight || 1;
  const aspect = srcW / srcH;

  const targetW = (params?.width as number) ?? srcW;
  const targetH = (params?.height as number) ?? srcH;
  const lockAspect = (params?.lockAspect as boolean) ?? true;
  const dpi = (params?.dpi as number) ?? DEFAULT_DPI;

  const [unit, setUnit] = useState<SizeUnit>('px');
  const [localW, setLocalW] = useState(formatVal(targetW, unit, dpi, srcW));
  const [localH, setLocalH] = useState(formatVal(targetH, unit, dpi, srcH));
  const [localDpi, setLocalDpi] = useState(String(dpi));

  useEffect(() => {
    setLocalW(formatVal(targetW, unit, dpi, srcW));
    setLocalH(formatVal(targetH, unit, dpi, srcH));
  }, [targetW, targetH, unit, dpi, srcW, srcH]);

  const emit = (w: number, h: number, lock: boolean, d: number = dpi) => {
    const isDefault = w === srcW && h === srcH;
    onChange(isDefault ? null : { width: w, height: h, lockAspect: lock, unit: unit, dpi: d });
  };

  const handleWidthCommit = () => {
    const raw = parseFloat(localW) || pxToUnit(srcW, unit, dpi, srcW);
    const w = Math.max(1, Math.min(65535, unitToPx(raw, unit, dpi, srcW)));
    const h = lockAspect ? Math.max(1, Math.round(w / aspect)) : targetH;
    emit(w, h, lockAspect);
  };

  const handleHeightCommit = () => {
    const raw = parseFloat(localH) || pxToUnit(srcH, unit, dpi, srcH);
    const h = Math.max(1, Math.min(65535, unitToPx(raw, unit, dpi, srcH)));
    const w = lockAspect ? Math.max(1, Math.round(h * aspect)) : targetW;
    emit(w, h, lockAspect);
  };

  const handleDpiCommit = () => {
    const d = Math.max(1, Math.min(9999, parseInt(localDpi, 10) || DEFAULT_DPI));
    emit(targetW, targetH, lockAspect, d);
  };

  const handleUnitChange = (u: SizeUnit) => {
    setUnit(u);
    setLocalW(formatVal(targetW, u, dpi, srcW));
    setLocalH(formatVal(targetH, u, dpi, srcH));
  };

  const scalePercent = Math.round((targetW / srcW) * 100);
  const suffix = unitSuffix(unit);

  const inputCls = 'w-full px-2 py-1 text-xs bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 tabular-nums focus:border-arc-gold-1 focus:outline-none';
  const selectCls = 'px-1.5 py-1 text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none';

  return (
    <PanelWrapper title="Image Size" active={!!params}>
      <div className="text-[10px] text-arc-text-3 mb-2">
        Original: {srcW} × {srcH} px
        {(unit === 'in' || unit === 'cm') && (
          <span> ({formatVal(srcW, unit, dpi, srcW)} × {formatVal(srcH, unit, dpi, srcH)} {suffix})</span>
        )}
      </div>

      {/* Unit selector + aspect lock + DPI */}
      <div className="flex items-center gap-1 mb-2">
        <select
          value={unit}
          onChange={(e) => handleUnitChange(e.target.value as SizeUnit)}
          className={selectCls}
        >
          <option value="px">Pixels</option>
          <option value="percent">Percent</option>
          <option value="in">Inches</option>
          <option value="cm">Centimeters</option>
        </select>
      </div>

      {(unit === 'in' || unit === 'cm') && (
        <div className="flex items-center gap-1 mb-2">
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
        </div>
      )}

      <div className="flex items-end gap-1">
        <div className="flex-1 space-y-0.5">
          <label className="text-[10px] uppercase text-arc-text-3 font-medium">
            Width {suffix}
          </label>
          <input
            type="number"
            min={unit === 'px' ? 1 : 0.01}
            max={unit === 'px' ? 65535 : unit === 'percent' ? 1000 : pxToUnit(65535, unit, dpi, srcW)}
            step={unitStep(unit)}
            value={localW}
            onChange={(e) => setLocalW(e.target.value)}
            onBlur={handleWidthCommit}
            onKeyDown={(e) => e.key === 'Enter' && handleWidthCommit()}
            className={inputCls}
          />
        </div>
        <button
          type="button"
          onClick={() => { const next = !lockAspect; emit(targetW, targetH, next); }}
          className={`shrink-0 w-7 h-7 flex items-center justify-center rounded border transition-colors ${
            lockAspect
              ? 'border-arc-gold-1 bg-arc-gold-1/20 text-arc-gold-1'
              : 'border-arc-border-1 text-arc-text-3 hover:text-arc-text-1'
          }`}
          title={lockAspect ? 'Unlock proportions' : 'Lock proportions'}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {lockAspect ? (
              <>
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </>
            ) : (
              <>
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 9.9-1" />
              </>
            )}
          </svg>
        </button>
        <div className="flex-1 space-y-0.5">
          <label className="text-[10px] uppercase text-arc-text-3 font-medium">
            Height {suffix}
          </label>
          <input
            type="number"
            min={unit === 'px' ? 1 : 0.01}
            max={unit === 'px' ? 65535 : unit === 'percent' ? 1000 : pxToUnit(65535, unit, dpi, srcH)}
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
        <div className="text-[10px] text-arc-text-3 mt-2">
          Scale: {scalePercent}% &mdash; {targetW} × {targetH} px
        </div>
      )}

      {params && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="w-full text-center text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors mt-2"
        >
          Reset
        </button>
      )}
    </PanelWrapper>
  );
}
