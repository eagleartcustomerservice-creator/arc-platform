'use client';

import { useState, useRef, useCallback } from 'react';
import { PanelWrapper } from './PanelWrapper';
import type { HistogramData } from '../../../lib/webgl/HistogramComputer';
import { HistogramComputer } from '../../../lib/webgl/HistogramComputer';

interface LevelsPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
  histogramData?: HistogramData | null;
}

type HandleId = 'black' | 'white' | 'mid' | 'outBlack' | 'outWhite';

const SVG_W = 260;
const PAD = 12;
const INNER = SVG_W - PAD * 2;
const HISTO_H = 80;
const HANDLE_ROW = 14;
const RAMP_H = 10;
const TOTAL_H = HISTO_H + HANDLE_ROW + RAMP_H + HANDLE_ROW;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function toNum(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** Convert gamma to midtone handle position (0-255 space) between black and white */
function gammaToPos(gamma: number, black: number, white: number): number {
  if (white <= black) return (black + white) / 2;
  return black + (white - black) * Math.pow(0.5, 1 / gamma);
}

/** Convert midtone handle position to gamma value */
function posToGamma(pos: number, black: number, white: number): number {
  if (white <= black) return 1;
  const t = (pos - black) / (white - black);
  const clamped = clamp(t, 0.01, 0.99);
  return Math.log(0.5) / Math.log(clamped);
}

function buildHistoPath(values: Float32Array, innerW: number, h: number, padX: number): string {
  let d = `M ${padX} ${h}`;
  for (let i = 0; i < 256; i++) {
    const x = padX + (i / 255) * innerW;
    const y = h - values[i] * h;
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${padX + innerW} ${h} Z`;
  return d;
}

export function LevelsPanel({ params, onChange, histogramData }: LevelsPanelProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragHandle, setDragHandle] = useState<HandleId | null>(null);

  // Read params with backward compat
  const blackPoint = toNum(
    params?.black_point ?? ((params?.black_in as number | undefined) != null ? Number(params?.black_in) * 255 : params?.black),
    0,
  );
  const whitePoint = toNum(
    params?.white_point ?? ((params?.white_in as number | undefined) != null ? Number(params?.white_in) * 255 : params?.white),
    255,
  );
  const midtone = toNum(params?.midtone ?? params?.gamma ?? params?.mid, 1.0);
  const outBlack = toNum(
    params?.out_black ?? ((params?.black_out as number | undefined) != null ? Number(params?.black_out) * 255 : undefined),
    0,
  );
  const outWhite = toNum(
    params?.out_white ?? ((params?.white_out as number | undefined) != null ? Number(params?.white_out) * 255 : undefined),
    255,
  );

  const emit = useCallback((overrides: Record<string, number>) => {
    const merged = {
      black_point: blackPoint,
      white_point: whitePoint,
      midtone,
      out_black: outBlack,
      out_white: outWhite,
      ...overrides,
    };
    const outB = clamp(Number(merged.out_black ?? 0), 0, 255);
    const outW = clamp(Number(merged.out_white ?? 255), 0, 255);
    onChange({
      ...merged,
      black_out: outB / 255,
      white_out: outW / 255,
    });
  }, [onChange, blackPoint, whitePoint, midtone, outBlack, outWhite]);

  // Convert clientX to 0-255 value
  const clientXToValue = useCallback((clientX: number): number => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return 128;
    const t = clamp((clientX - rect.left - PAD) / INNER, 0, 1);
    return Math.round(t * 255);
  }, []);

  const handlePointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragHandle) return;
    const val = clientXToValue(e.clientX);

    switch (dragHandle) {
      case 'black': {
        const bp = clamp(val, 0, whitePoint - 1);
        const newMid = posToGamma(gammaToPos(midtone, blackPoint, whitePoint), bp, whitePoint);
        emit({ black_point: bp, midtone: Math.round(clamp(newMid, 0.1, 3.0) * 100) / 100 });
        break;
      }
      case 'white': {
        const wp = clamp(val, blackPoint + 1, 255);
        const newMid = posToGamma(gammaToPos(midtone, blackPoint, whitePoint), blackPoint, wp);
        emit({ white_point: wp, midtone: Math.round(clamp(newMid, 0.1, 3.0) * 100) / 100 });
        break;
      }
      case 'mid': {
        const pos = clamp(val, blackPoint + 1, whitePoint - 1);
        const gamma = posToGamma(pos, blackPoint, whitePoint);
        emit({ midtone: Math.round(clamp(gamma, 0.1, 3.0) * 100) / 100 });
        break;
      }
      case 'outBlack': {
        emit({ out_black: clamp(val, 0, outWhite - 1) });
        break;
      }
      case 'outWhite': {
        emit({ out_white: clamp(val, outBlack + 1, 255) });
        break;
      }
    }
  }, [dragHandle, clientXToValue, blackPoint, whitePoint, midtone, outBlack, outWhite, emit]);

  const endDrag = useCallback(() => setDragHandle(null), []);

  // Histogram path
  const histoValues = histogramData
    ? HistogramComputer.normalize(histogramData.l)
    : null;
  const histoPath = histoValues ? buildHistoPath(histoValues, INNER, HISTO_H, PAD) : '';

  // Handle positions (SVG x coords)
  const bx = PAD + (blackPoint / 255) * INNER;
  const wx = PAD + (whitePoint / 255) * INNER;
  const midPos = gammaToPos(midtone, blackPoint, whitePoint);
  const mx = PAD + (midPos / 255) * INNER;
  const obx = PAD + (outBlack / 255) * INNER;
  const owx = PAD + (outWhite / 255) * INNER;

  // Row y-offsets
  const inputHandleY = HISTO_H;
  const rampY = HISTO_H + HANDLE_ROW;
  const outputHandleY = rampY + RAMP_H;

  const triangle = (
    x: number,
    y: number,
    id: HandleId,
    fill: string,
    label: string,
  ) => (
    <g key={id}>
      <polygon
        points={`${x},${y} ${x - 5},${y + 11} ${x + 5},${y + 11}`}
        fill={dragHandle === id ? 'var(--arc-gold-1)' : fill}
        stroke="var(--arc-border-1)"
        strokeWidth={0.5}
        cursor="ew-resize"
        onPointerDown={(e) => {
          e.preventDefault();
          (e.target as Element).setPointerCapture(e.pointerId);
          setDragHandle(id);
        }}
      />
      <title>{label}</title>
    </g>
  );

  return (
    <PanelWrapper title="Levels" active={!!params}>
      <div className="flex justify-center">
        <svg
          ref={svgRef}
          width={SVG_W}
          height={TOTAL_H}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerLeave={endDrag}
        >
          {/* Histogram background */}
          <rect x={PAD} y={0} width={INNER} height={HISTO_H} fill="#111" rx={2} />

          {/* Histogram fill */}
          {histoPath && (
            <path d={histoPath} fill="rgba(190,190,190,0.35)" />
          )}

          {/* Histogram border */}
          <rect x={PAD} y={0} width={INNER} height={HISTO_H} fill="none" stroke="var(--arc-border-1)" strokeWidth={0.5} rx={2} />

          {/* Input handles row */}
          {triangle(bx, inputHandleY, 'black', '#222', `Black Point: ${blackPoint}`)}
          {triangle(mx, inputHandleY, 'mid', '#888', `Midtone: ${midtone.toFixed(2)}`)}
          {triangle(wx, inputHandleY, 'white', '#ddd', `White Point: ${whitePoint}`)}

          {/* Gradient ramp */}
          <defs>
            <linearGradient id="levels-ramp">
              <stop offset="0%" stopColor="#000" />
              <stop offset="100%" stopColor="#fff" />
            </linearGradient>
          </defs>
          <rect x={PAD} y={rampY} width={INNER} height={RAMP_H} fill="url(#levels-ramp)" rx={1} />

          {/* Output handles row */}
          {triangle(obx, outputHandleY, 'outBlack', '#333', `Output Black: ${outBlack}`)}
          {triangle(owx, outputHandleY, 'outWhite', '#ccc', `Output White: ${outWhite}`)}
        </svg>
      </div>

      {/* Numeric readout */}
      <div className="flex justify-between px-3 text-[9px] font-mono text-arc-text-3 mt-0.5">
        <span>{blackPoint}</span>
        <span>{midtone.toFixed(2)}</span>
        <span>{whitePoint}</span>
      </div>
      <div className="flex justify-between px-3 text-[9px] font-mono text-arc-text-3">
        <span>Out: {outBlack}</span>
        <span>Out: {outWhite}</span>
      </div>

      {params && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="w-full text-center text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors mt-1"
        >
          Reset Levels
        </button>
      )}
    </PanelWrapper>
  );
}
