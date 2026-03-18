'use client';

import { useState, useRef, useCallback } from 'react';
import { PanelWrapper } from './PanelWrapper';
import type { HistogramData } from '../../../lib/webgl/HistogramComputer';
import { HistogramComputer } from '../../../lib/webgl/HistogramComputer';

interface CurvesPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
  histogramData?: HistogramData | null;
}

interface CurvePoint {
  x: number;
  y: number;
}

type CurveChannel = 'master' | 'r' | 'g' | 'b';

const DEFAULT_POINTS: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 0.25, y: 0.25 },
  { x: 0.5, y: 0.5 },
  { x: 0.75, y: 0.75 },
  { x: 1, y: 1 },
];

const SVG_SIZE = 220;
const PAD = 16;
const INNER = SVG_SIZE - PAD * 2;

const CHANNEL_COLORS: Record<CurveChannel, string> = {
  master: 'var(--arc-gold-1)',
  r: '#ff5050',
  g: '#50c850',
  b: '#5078ff',
};

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function toCurvePoint(value: unknown): CurvePoint | null {
  let xRaw: unknown;
  let yRaw: unknown;
  if (Array.isArray(value) && value.length >= 2) {
    xRaw = value[0];
    yRaw = value[1];
  } else if (value && typeof value === 'object') {
    xRaw = (value as Record<string, unknown>).x;
    yRaw = (value as Record<string, unknown>).y;
  } else {
    return null;
  }

  const x = Number(xRaw);
  const y = Number(yRaw);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: clamp01(x), y: clamp01(y) };
}

export function CurvesPanel({ params, onChange, histogramData }: CurvesPanelProps) {
  const [activeChannel, setActiveChannel] = useState<CurveChannel>('master');

  const getChannelPoints = (channel: CurveChannel): CurvePoint[] => {
    if (!params) return DEFAULT_POINTS;
    const key = channel === 'master' ? 'points' : `${channel}_points`;
    const raw = params[key];
    if (!Array.isArray(raw)) return DEFAULT_POINTS;
    const parsed = raw.map((point) => toCurvePoint(point)).filter((point): point is CurvePoint => point !== null);
    return parsed.length >= 2 ? parsed : DEFAULT_POINTS;
  };

  const setChannelPoints = (channel: CurveChannel, points: CurvePoint[]) => {
    const key = channel === 'master' ? 'points' : `${channel}_points`;
    onChange({ ...(params ?? {}), [key]: points });
  };

  const points = getChannelPoints(activeChannel);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const toSvg = (p: CurvePoint) => ({
    cx: PAD + p.x * INNER,
    cy: PAD + (1 - p.y) * INNER,
  });

  const fromSvg = useCallback(
    (clientX: number, clientY: number): CurvePoint => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0.5, y: 0.5 };
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: Math.max(0, Math.min(1, (sx - PAD) / INNER)),
        y: Math.max(0, Math.min(1, 1 - (sy - PAD) / INNER)),
      };
    },
    [],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (dragIdx === null || dragIdx === 0 || dragIdx === points.length - 1) return;
      const p = fromSvg(e.clientX, e.clientY);
      const next = [...points];
      next[dragIdx] = p;
      setChannelPoints(activeChannel, next);
    },
    [dragIdx, points, fromSvg, activeChannel],
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      const p = fromSvg(e.clientX, e.clientY);
      // Add a new point if not too close to existing ones
      const tooClose = points.some((pt) => Math.abs(pt.x - p.x) < 0.03);
      if (!tooClose && points.length < 16) {
        const newPoints = [...points, p].sort((a, b) => a.x - b.x);
        setChannelPoints(activeChannel, newPoints);
      }
    },
    [points, fromSvg, activeChannel],
  );

  // Draw smooth PCHIP curve by sampling densely (64 steps)
  const pathD = (() => {
    if (points.length < 2) return '';
    const sorted = [...points].sort((a, b) => a.x - b.x);
    const n = sorted.length;

    // For 2 points: straight line
    if (n === 2) {
      const s0 = toSvg(sorted[0]);
      const s1 = toSvg(sorted[1]);
      return `M ${s0.cx} ${s0.cy} L ${s1.cx} ${s1.cy}`;
    }

    // PCHIP tangent computation (Fritsch–Carlson)
    const x = sorted.map((p) => p.x);
    const y = sorted.map((p) => p.y);
    const h = new Array(n - 1);
    const delta = new Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      h[i] = x[i + 1] - x[i];
      delta[i] = h[i] > 0 ? (y[i + 1] - y[i]) / h[i] : 0;
    }

    const d = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i++) {
      const d0 = delta[i - 1], d1 = delta[i];
      if (d0 === 0 || d1 === 0 || (d0 > 0) !== (d1 > 0)) {
        d[i] = 0;
      } else {
        const w1 = 2 * h[i] + h[i - 1];
        const w2 = h[i] + 2 * h[i - 1];
        d[i] = (w1 + w2) / (w1 / d0 + w2 / d1);
      }
    }

    // Endpoint tangents
    {
      let t0 = ((2 * h[0] + h[1]) * delta[0] - h[0] * delta[1]) / (h[0] + h[1]);
      if ((t0 > 0) !== (delta[0] > 0)) t0 = 0;
      else if (Math.abs(t0) > 3 * Math.abs(delta[0])) t0 = 3 * delta[0];
      d[0] = t0;
    }
    {
      let tn = ((2 * h[n - 2] + h[n - 3]) * delta[n - 2] - h[n - 2] * delta[n - 3]) / (h[n - 2] + h[n - 3]);
      if ((tn > 0) !== (delta[n - 2] > 0)) tn = 0;
      else if (Math.abs(tn) > 3 * Math.abs(delta[n - 2])) tn = 3 * delta[n - 2];
      d[n - 1] = tn;
    }

    // Sample 64 points along the curve
    const STEPS = 64;
    const parts: string[] = [];
    let seg = 0;
    for (let step = 0; step <= STEPS; step++) {
      const t = step / STEPS;
      while (seg < n - 2 && t > x[seg + 1]) seg++;

      const segH = h[seg];
      let val: number;
      if (segH <= 0) {
        val = y[seg + 1];
      } else {
        const u = (t - x[seg]) / segH;
        const u2 = u * u, u3 = u2 * u;
        val = (2 * u3 - 3 * u2 + 1) * y[seg]
            + (u3 - 2 * u2 + u) * segH * d[seg]
            + (-2 * u3 + 3 * u2) * y[seg + 1]
            + (u3 - u2) * segH * d[seg + 1];
      }
      val = Math.max(0, Math.min(1, val));
      const { cx, cy } = toSvg({ x: t, y: val });
      parts.push(step === 0 ? `M ${cx} ${cy}` : `L ${cx} ${cy}`);
    }
    return parts.join(' ');
  })();

  // Build histogram backdrop SVG paths (RGB overlay)
  const buildHistoPath = (values: Float32Array): string => {
    let d = `M ${PAD} ${PAD + INNER}`;
    for (let i = 0; i < 256; i++) {
      const x = PAD + (i / 255) * INNER;
      const y = PAD + INNER - values[i] * INNER;
      d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    d += ` L ${PAD + INNER} ${PAD + INNER} Z`;
    return d;
  };

  // Shared ceiling across R/G/B for accurate relative heights
  const rgbCeiling = histogramData
    ? HistogramComputer.sharedCeiling(histogramData.r, histogramData.g, histogramData.b)
    : 0;
  const histoR = histogramData ? HistogramComputer.normalizeWith(histogramData.r, rgbCeiling) : null;
  const histoG = histogramData ? HistogramComputer.normalizeWith(histogramData.g, rgbCeiling) : null;
  const histoB = histogramData ? HistogramComputer.normalizeWith(histogramData.b, rgbCeiling) : null;
  const histoPathR = histoR ? buildHistoPath(histoR) : '';
  const histoPathG = histoG ? buildHistoPath(histoG) : '';
  const histoPathB = histoB ? buildHistoPath(histoB) : '';

  return (
    <PanelWrapper title="Curves" active={!!params}>
      {/* Channel tabs */}
      <div className="flex gap-0.5 mb-2 px-1">
        {(['master', 'r', 'g', 'b'] as const).map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => setActiveChannel(ch)}
            className={`flex-1 py-0.5 text-[10px] font-semibold rounded transition-colors ${
              activeChannel === ch
                ? 'bg-arc-bg-3 text-arc-text-1'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
            style={activeChannel === ch ? { color: CHANNEL_COLORS[ch] } : undefined}
          >
            {ch === 'master' ? 'Master' : ch.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="flex justify-center">
        <svg
          ref={svgRef}
          width={SVG_SIZE}
          height={SVG_SIZE}
          className="cursor-crosshair"
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDragIdx(null)}
          onPointerLeave={() => setDragIdx(null)}
          onDoubleClick={handleDoubleClick}
        >
          {/* Background */}
          <rect x={PAD} y={PAD} width={INNER} height={INNER} fill="var(--arc-bg-3)" rx={2} />

          {/* RGB histogram backdrop */}
          {histoPathR && (
            <g style={{ mixBlendMode: 'screen' }}>
              <path d={histoPathR} fill="rgba(220, 40, 40, 0.55)" opacity={activeChannel === 'r' ? 0.9 : 0.35} />
            </g>
          )}
          {histoPathG && (
            <g style={{ mixBlendMode: 'screen' }}>
              <path d={histoPathG} fill="rgba(40, 180, 40, 0.55)" opacity={activeChannel === 'g' ? 0.9 : 0.35} />
            </g>
          )}
          {histoPathB && (
            <g style={{ mixBlendMode: 'screen' }}>
              <path d={histoPathB} fill="rgba(50, 100, 240, 0.55)" opacity={activeChannel === 'b' ? 0.9 : 0.35} />
            </g>
          )}

          {/* Grid lines */}
          <line x1={PAD + INNER / 4} y1={PAD} x2={PAD + INNER / 4} y2={PAD + INNER} stroke="var(--arc-border-1)" strokeWidth={0.5} />
          <line x1={PAD + INNER / 2} y1={PAD} x2={PAD + INNER / 2} y2={PAD + INNER} stroke="var(--arc-border-1)" strokeWidth={0.5} />
          <line x1={PAD + INNER * 3 / 4} y1={PAD} x2={PAD + INNER * 3 / 4} y2={PAD + INNER} stroke="var(--arc-border-1)" strokeWidth={0.5} />
          <line x1={PAD} y1={PAD + INNER / 4} x2={PAD + INNER} y2={PAD + INNER / 4} stroke="var(--arc-border-1)" strokeWidth={0.5} />
          <line x1={PAD} y1={PAD + INNER / 2} x2={PAD + INNER} y2={PAD + INNER / 2} stroke="var(--arc-border-1)" strokeWidth={0.5} />
          <line x1={PAD} y1={PAD + INNER * 3 / 4} x2={PAD + INNER} y2={PAD + INNER * 3 / 4} stroke="var(--arc-border-1)" strokeWidth={0.5} />

          {/* Diagonal reference */}
          <line x1={PAD} y1={PAD + INNER} x2={PAD + INNER} y2={PAD} stroke="var(--arc-border-2)" strokeWidth={0.5} strokeDasharray="4 2" />

          {/* Curve */}
          <path d={pathD} fill="none" stroke={CHANNEL_COLORS[activeChannel]} strokeWidth={2} />

          {/* Control points */}
          {points.map((p, i) => {
            const { cx, cy } = toSvg(p);
            return (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={5}
                fill={dragIdx === i ? CHANNEL_COLORS[activeChannel] : 'var(--arc-bg-1)'}
                stroke={CHANNEL_COLORS[activeChannel]}
                strokeWidth={1.5}
                className="cursor-grab"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setDragIdx(i);
                }}
              />
            );
          })}

          {/* Border */}
          <rect x={PAD} y={PAD} width={INNER} height={INNER} fill="none" stroke="var(--arc-border-1)" strokeWidth={1} />
        </svg>
      </div>
      {params && (
        <button
          type="button"
          onClick={() => onChange(null)}
          className="w-full text-center text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors mt-1"
        >
          Reset Curves
        </button>
      )}
    </PanelWrapper>
  );
}
