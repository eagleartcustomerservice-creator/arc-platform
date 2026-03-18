'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface WhiteBalancePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
  /** Whether the WB sampler eyedropper is active */
  samplerActive?: boolean;
  /** Toggle sampler mode on/off — parent should switch tool to wbPicker */
  onSamplerToggle?: (active: boolean) => void;
  /** Called by parent when a pixel is sampled (RGB 0-255) */
  sampledColor?: { r: number; g: number; b: number } | null;
  /** Detected as-shot white balance from the source image */
  asShotTemp?: number;
  asShotTint?: number;
}

type WbMode = 'as_shot' | 'temp' | 'multipliers';

/**
 * Convert an sRGB sample (the color the user clicked, which should be neutral)
 * into white balance multipliers and an approximate color temperature.
 *
 * Logic: if the user clicks something that should be white/gray, the captured
 * RGB tells us the color cast. Invert it to get correction multipliers.
 * Temperature is estimated via McCamy's approximation from the chromaticity.
 */
function rgbToWhiteBalance(r: number, g: number, b: number) {
  const safeR = Math.max(r, 1);
  const safeG = Math.max(g, 1);
  const safeB = Math.max(b, 1);

  // The sampled pixel should be neutral. Its RGB tells us the color cast.
  // Normalize to the max channel so we measure the imbalance, not brightness.
  const maxCh = Math.max(safeR, safeG, safeB);
  const normR = safeR / maxCh;
  const normG = safeG / maxCh;
  const normB = safeB / maxCh;

  // Multipliers: invert the normalized color cast (reference = green channel)
  // If sampled pixel is perfectly neutral: normR=normG=normB=1 → muls all 1.0
  // If sampled pixel is warm (R high, B low): rMul < 1, bMul > 1 → cools image
  const rMul = Math.round((normG / normR) * 100) / 100;
  const gMul = 1.0;
  const bMul = Math.round((normG / normB) * 100) / 100;

  // Temperature: estimate how much the cast deviates from daylight (6500K).
  // Blue-heavy cast → image is too cool → raise temp to warm it.
  // Red-heavy cast → image is too warm → lower temp to cool it.
  // log(B/R) gives a signed deviation: positive = blue-biased, negative = red-biased.
  const logRatio = Math.log(normB / normR);
  // Scale: ±0.7 log range maps to ±4000K around 6500K base
  const tempK = Math.round(Math.min(12000, Math.max(2000, 6500 + logRatio * 5700)));

  // Tint: green deviation from the red-blue average.
  // Positive tint = too much green → shift toward magenta.
  const avgRB = (normR + normB) / 2;
  const tintRaw = avgRB > 0.01 ? ((normG - avgRB) / avgRB) * -50 : 0;
  const tint = Math.round(Math.min(100, Math.max(-100, tintRaw)));

  return { rMul, gMul, bMul, tempK, tint };
}

export function WhiteBalancePanel({
  params,
  onChange,
  samplerActive = false,
  onSamplerToggle,
  sampledColor,
  asShotTemp = 5500,
  asShotTint = 0,
}: WhiteBalancePanelProps) {
  const mode = ((params?.mode as WbMode) ?? (params ? 'temp' : 'as_shot'));
  const temp = (
    (params?.temperature as number)
    ?? (params?.temp_k as number)
    ?? (params?.temp as number)
    ?? 5500
  );
  const tint = (params?.tint as number) ?? 0;
  const rMul = (params?.r_mul as number) ?? 1.0;
  const gMul = (params?.g_mul as number) ?? 1.0;
  const bMul = (params?.b_mul as number) ?? 1.0;

  // Derive active mode from params — external changes (like the WB sampler
  // applying { mode: 'temp', temperature, tint }) must switch the visible tab.
  const activeMode = mode;

  const handleModeChange = (m: WbMode) => {
    if (m === 'as_shot') {
      onChange(null);
    } else if (m === 'temp') {
      onChange({ mode: 'temp', temperature: temp, tint });
    } else {
      onChange({ mode: 'multipliers', r_mul: rMul, g_mul: gMul, b_mul: bMul });
    }
  };

  // Track the color present when sampler activated (ignore stale values)
  const colorOnActivationRef = useRef<string | null>(null);
  const [lastApplied, setLastApplied] = useState<string | null>(null);

  // Snapshot on activation
  useEffect(() => {
    if (samplerActive) {
      colorOnActivationRef.current = sampledColor
        ? `${sampledColor.r},${sampledColor.g},${sampledColor.b}`
        : '__none__';
    } else {
      colorOnActivationRef.current = null;
    }
  }, [samplerActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // Apply sampled color when a NEW pick arrives (in useEffect, not during render)
  useEffect(() => {
    if (!sampledColor || !samplerActive || colorOnActivationRef.current === null) return;
    const key = `${sampledColor.r},${sampledColor.g},${sampledColor.b}`;
    if (key === colorOnActivationRef.current) return; // stale — was there before activation
    setLastApplied(key);
    const wb = rgbToWhiteBalance(sampledColor.r, sampledColor.g, sampledColor.b);
    if (activeMode === 'multipliers') {
      onChange({ mode: 'multipliers', r_mul: wb.rMul, g_mul: wb.gMul, b_mul: wb.bMul });
    } else {
      onChange({ mode: 'temp', temperature: wb.tempK, tint: wb.tint });
    }
    onSamplerToggle?.(false);
  }, [sampledColor]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleSampler = useCallback(() => {
    onSamplerToggle?.(!samplerActive);
  }, [samplerActive, onSamplerToggle]);

  return (
    <PanelWrapper title="White Balance" active={!!params}>
      {/* Sampler tool */}
      <button
        type="button"
        onClick={toggleSampler}
        className={`w-full flex items-center gap-2 px-3 py-2 mb-3 rounded-[var(--arc-radius-button)] border text-[10px] font-medium transition-all ${
          samplerActive
            ? 'border-arc-gold-1/60 bg-arc-gold-1/10 text-arc-gold-1'
            : 'border-arc-border-1 bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1 hover:border-arc-gold-border/30'
        }`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 22l1-1h3l9-9" />
          <path d="M3 21v-3l9-9" />
          <path d="M14.5 5.5l4-4a1.414 1.414 0 012 2l-4 4" />
          <path d="M12 8l4 4" />
        </svg>
        {samplerActive ? 'Click image to sample white point...' : 'Sample White Point'}
      </button>

      {/* Sampled color preview */}
      {sampledColor && lastApplied && (
        <div className="flex items-center gap-2 mb-3 px-1">
          <div
            className="w-5 h-5 rounded border border-arc-border-1"
            style={{ backgroundColor: `rgb(${sampledColor.r},${sampledColor.g},${sampledColor.b})` }}
          />
          <span className="text-[10px] text-arc-text-3 font-mono">
            R{sampledColor.r} G{sampledColor.g} B{sampledColor.b}
          </span>
        </div>
      )}

      {/* Mode tabs */}
      <div className="flex gap-1 mb-3">
        {(['as_shot', 'temp', 'multipliers'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => handleModeChange(m)}
            className={`flex-1 px-2 py-1 text-[10px] rounded-[var(--arc-radius-button)] font-medium transition-colors ${
              activeMode === m
                ? 'bg-arc-gold-1 text-arc-black'
                : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
            }`}
          >
            {m === 'as_shot' ? 'As Shot' : m === 'temp' ? 'Temp' : 'Manual'}
          </button>
        ))}
      </div>

      {activeMode === 'temp' && (
        <>
          <RangeSlider label="Temperature" value={temp} min={2000} max={12000} step={100} unit="K" defaultValue={5500} onChange={(v) => onChange({ mode: 'temp', temperature: v, tint })} />
          <RangeSlider label="Tint" value={tint} min={-100} max={100} defaultValue={0} onChange={(v) => onChange({ mode: 'temp', temperature: temp, tint: v })} />
          <button
            type="button"
            onClick={() => onChange({ mode: 'temp', temperature: 5500, tint: 0 })}
            className="mt-2 w-full text-[10px] font-medium text-arc-text-3 hover:text-arc-text-1 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border/40 transition-colors"
          >
            Reset to Default
          </button>
        </>
      )}

      {activeMode === 'multipliers' && (
        <>
          <RangeSlider label="Red" value={rMul} min={0.1} max={3.0} step={0.01} defaultValue={1.0} onChange={(v) => onChange({ mode: 'multipliers', r_mul: v, g_mul: gMul, b_mul: bMul })} />
          <RangeSlider label="Green" value={gMul} min={0.1} max={3.0} step={0.01} defaultValue={1.0} onChange={(v) => onChange({ mode: 'multipliers', r_mul: rMul, g_mul: v, b_mul: bMul })} />
          <RangeSlider label="Blue" value={bMul} min={0.1} max={3.0} step={0.01} defaultValue={1.0} onChange={(v) => onChange({ mode: 'multipliers', r_mul: rMul, g_mul: gMul, b_mul: v })} />
          <button
            type="button"
            onClick={() => onChange({ mode: 'multipliers', r_mul: 1.0, g_mul: 1.0, b_mul: 1.0 })}
            className="mt-2 w-full text-[10px] font-medium text-arc-text-3 hover:text-arc-text-1 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border/40 transition-colors"
          >
            Reset to Default
          </button>
        </>
      )}

      {activeMode === 'as_shot' && (
        <div className="space-y-2">
          <p className="text-[10px] text-arc-text-3 mb-2">Using camera white balance as captured.</p>
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] text-arc-text-3">Temperature</span>
            <span className="text-[11px] font-mono text-arc-text-2">{asShotTemp.toLocaleString()}K</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-gradient-to-r from-blue-500 via-white to-amber-500 relative">
            <div
              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-arc-gold-1 shadow-sm"
              style={{ left: `${Math.min(100, Math.max(0, ((asShotTemp - 2000) / 10000) * 100))}%` }}
            />
          </div>
          <div className="flex items-center justify-between px-1 mt-2">
            <span className="text-[10px] text-arc-text-3">Tint</span>
            <span className="text-[11px] font-mono text-arc-text-2">{asShotTint > 0 ? '+' : ''}{asShotTint}</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-gradient-to-r from-green-500 via-white to-fuchsia-500 relative">
            <div
              className="absolute top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-white border-2 border-arc-gold-1 shadow-sm"
              style={{ left: `${Math.min(100, Math.max(0, ((asShotTint + 100) / 200) * 100))}%` }}
            />
          </div>
        </div>
      )}
    </PanelWrapper>
  );
}
