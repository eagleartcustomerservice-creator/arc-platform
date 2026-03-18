'use client';

import { useState, useEffect } from 'react';
import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface ResamplePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
  imageWidth: number;
  imageHeight: number;
}

type ResampleMethod = 'bilinear' | 'bicubic' | 'lanczos3' | 'nearest';

const METHODS: Array<{ label: string; value: ResampleMethod }> = [
  { label: 'Bilinear', value: 'bilinear' },
  { label: 'Bicubic', value: 'bicubic' },
  { label: 'Lanczos 3', value: 'lanczos3' },
  { label: 'Nearest', value: 'nearest' },
];

const SCALE_PRESETS = [25, 50, 75, 100, 150, 200, 300, 400];

export function ResamplePanel({ params, onChange, imageWidth, imageHeight }: ResamplePanelProps) {
  const srcW = imageWidth || 1;
  const srcH = imageHeight || 1;
  const aspect = srcW / srcH;

  const scalePercent = (params?.scale as number) ?? 100;
  const method = (params?.method as ResampleMethod) ?? 'bicubic';
  const lockAspect = (params?.lockAspect as boolean) ?? true;

  const outW = (params?.width as number) ?? Math.round(srcW * scalePercent / 100);
  const outH = (params?.height as number) ?? Math.round(srcH * scalePercent / 100);

  const [localW, setLocalW] = useState(String(outW));
  const [localH, setLocalH] = useState(String(outH));

  useEffect(() => {
    setLocalW(String(outW));
    setLocalH(String(outH));
  }, [outW, outH]);

  const emit = (w: number, h: number, m: ResampleMethod, lock: boolean) => {
    const pct = Math.round((w / srcW) * 100);
    const isDefault = w === srcW && h === srcH;
    onChange(isDefault ? null : { width: w, height: h, scale: pct, method: m, lockAspect: lock });
  };

  const handleScaleChange = (pct: number) => {
    const w = Math.max(1, Math.round(srcW * pct / 100));
    const h = Math.max(1, Math.round(srcH * pct / 100));
    emit(w, h, method, lockAspect);
  };

  const handleWidthCommit = () => {
    const w = Math.max(1, Math.min(65535, parseInt(localW, 10) || srcW));
    const h = lockAspect ? Math.max(1, Math.round(w / aspect)) : outH;
    emit(w, h, method, lockAspect);
  };

  const handleHeightCommit = () => {
    const h = Math.max(1, Math.min(65535, parseInt(localH, 10) || srcH));
    const w = lockAspect ? Math.max(1, Math.round(h * aspect)) : outW;
    emit(w, h, method, lockAspect);
  };

  const inputCls = 'w-full px-2 py-1 text-xs bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 tabular-nums focus:border-arc-gold-1 focus:outline-none';

  return (
    <PanelWrapper title="Resample" active={!!params}>
      <div className="text-[10px] text-arc-text-3 mb-2">
        Source: {srcW} × {srcH} px
      </div>

      <RangeSlider
        label="Scale"
        value={scalePercent}
        min={10}
        max={400}
        defaultValue={100}
        onChange={handleScaleChange}
        onReset={() => onChange(null)}
      />

      {/* Scale presets */}
      <div className="flex flex-wrap gap-1 mt-1 mb-2">
        {SCALE_PRESETS.map((pct) => (
          <button
            key={pct}
            type="button"
            onClick={() => handleScaleChange(pct)}
            className={`px-1.5 py-0.5 text-[10px] rounded border transition-colors ${
              scalePercent === pct
                ? 'border-arc-gold-1 bg-arc-gold-1/20 text-arc-gold-1'
                : 'border-arc-border-1 text-arc-text-3 hover:border-arc-text-3'
            }`}
          >
            {pct}%
          </button>
        ))}
      </div>

      <div className="flex items-center gap-1 mb-2">
        <button
          type="button"
          onClick={() => emit(outW, outH, method, !lockAspect)}
          className={`px-2 py-0.5 text-[10px] rounded border transition-colors ${
            lockAspect
              ? 'border-arc-gold-1 bg-arc-gold-1/20 text-arc-gold-1'
              : 'border-arc-border-1 text-arc-text-3 hover:text-arc-text-1'
          }`}
          title="Constrain proportions"
        >
          {lockAspect ? 'Linked' : 'Unlinked'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-0.5">
          <label className="text-[10px] uppercase text-arc-text-3 font-medium">Width px</label>
          <input
            type="number"
            min={1}
            max={65535}
            step={1}
            value={localW}
            onChange={(e) => setLocalW(e.target.value)}
            onBlur={handleWidthCommit}
            onKeyDown={(e) => e.key === 'Enter' && handleWidthCommit()}
            className={inputCls}
          />
        </div>
        <div className="space-y-0.5">
          <label className="text-[10px] uppercase text-arc-text-3 font-medium">Height px</label>
          <input
            type="number"
            min={1}
            max={65535}
            step={1}
            value={localH}
            onChange={(e) => setLocalH(e.target.value)}
            onBlur={handleHeightCommit}
            onKeyDown={(e) => e.key === 'Enter' && handleHeightCommit()}
            className={inputCls}
          />
        </div>
      </div>

      {/* Resample method */}
      <div className="mt-2">
        <div className="text-[10px] uppercase text-arc-text-3 font-medium mb-1">Method</div>
        <select
          value={method}
          onChange={(e) => emit(outW, outH, e.target.value as ResampleMethod, lockAspect)}
          className="w-full px-2 py-1 text-xs bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none"
        >
          {METHODS.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
      </div>

      {params && (
        <div className="text-[10px] text-arc-text-3 mt-2">
          Output: {outW} × {outH} px ({scalePercent}%)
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
