'use client';

import { useMemo, useState } from 'react';
import type { HistogramData } from '../../lib/webgl/HistogramComputer';
import {
  HistogramComputer,
  ZONE_SHADOWS_END,
  ZONE_HIGHLIGHTS_START,
  type ChannelStats,
} from '../../lib/webgl/HistogramComputer';

type HistogramMode = 'rgb' | 'r' | 'g' | 'b' | 'l';

interface HistogramProps {
  data: HistogramData | null;
}

/**
 * Photoshop-style histogram with layered R/G/B display.
 * Shows shadow / midtone / highlight zone labels, boundary markers,
 * and per-channel numerical statistics (mean, median, std dev, zone %).
 */
export function Histogram({ data }: HistogramProps) {
  const [mode, setMode] = useState<HistogramMode>('rgb');

  const stats = useMemo(() => {
    if (!data) return null;
    return {
      r: HistogramComputer.channelStats(data.r),
      g: HistogramComputer.channelStats(data.g),
      b: HistogramComputer.channelStats(data.b),
      l: HistogramComputer.channelStats(data.l),
    };
  }, [data]);

  if (!data) {
    return (
      <div className="px-3 py-2">
        <div className="flex h-[100px] items-center justify-center rounded bg-[#111] text-[10px] text-arc-text-3">
          No histogram data
        </div>
      </div>
    );
  }

  const width = 256;
  const height = 100;

  // Zone boundary x-coordinates in SVG space
  const shadowX = (ZONE_SHADOWS_END / 255) * width;
  const highlightX = (ZONE_HIGHLIGHTS_START / 255) * width;

  // Shared ceiling across R, G, B so relative channel heights are accurate
  const ceiling = HistogramComputer.sharedCeiling(data.r, data.g, data.b);
  const normR = HistogramComputer.normalizeWith(data.r, ceiling);
  const normG = HistogramComputer.normalizeWith(data.g, ceiling);
  const normB = HistogramComputer.normalizeWith(data.b, ceiling);
  const normL = HistogramComputer.normalizeWith(data.l, HistogramComputer.sharedCeiling(data.l));

  // Pick the active stat(s) for the readout
  const activeStats = getActiveStats(mode, stats);

  return (
    <div className="px-3 py-2">
      {/* Channel mode selector */}
      <div className="mb-1.5 flex items-center gap-1">
        {(['rgb', 'r', 'g', 'b', 'l'] as HistogramMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide rounded transition-colors ${
              mode === m
                ? 'bg-arc-bg-2 text-arc-text-1'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
            style={mode === m ? { color: modeAccent(m) } : undefined}
          >
            {m === 'l' ? 'Lum' : m.toUpperCase()}
          </button>
        ))}
      </div>

      {/* SVG histogram with zone overlays */}
      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full rounded-t"
          style={{ height: '100px' }}
          preserveAspectRatio="none"
        >
          <rect width={width} height={height} fill="#111" />

          {/* Zone background tints */}
          <rect x={0} y={0} width={shadowX} height={height} fill="rgba(255,255,255,0.02)" />
          <rect x={highlightX} y={0} width={width - highlightX} height={height} fill="rgba(255,255,255,0.04)" />

          {/* Zone boundary lines */}
          <line x1={shadowX} y1={0} x2={shadowX} y2={height} stroke="rgba(255,255,255,0.12)" strokeWidth={0.5} strokeDasharray="2,2" />
          <line x1={highlightX} y1={0} x2={highlightX} y2={height} stroke="rgba(255,255,255,0.12)" strokeWidth={0.5} strokeDasharray="2,2" />

          {/* Histogram fills */}
          {mode === 'rgb' && (
            <>
              <g style={{ mixBlendMode: 'screen' }}>
                <path d={buildAreaPath(normR, width, height)} fill="rgb(220, 40, 40)" opacity={0.85} />
              </g>
              <g style={{ mixBlendMode: 'screen' }}>
                <path d={buildAreaPath(normG, width, height)} fill="rgb(40, 180, 40)" opacity={0.85} />
              </g>
              <g style={{ mixBlendMode: 'screen' }}>
                <path d={buildAreaPath(normB, width, height)} fill="rgb(50, 100, 240)" opacity={0.85} />
              </g>
            </>
          )}

          {mode === 'r' && (
            <path d={buildAreaPath(normR, width, height)} fill="rgb(220, 40, 40)" opacity={0.9} />
          )}
          {mode === 'g' && (
            <path d={buildAreaPath(normG, width, height)} fill="rgb(40, 180, 40)" opacity={0.9} />
          )}
          {mode === 'b' && (
            <path d={buildAreaPath(normB, width, height)} fill="rgb(50, 100, 240)" opacity={0.9} />
          )}
          {mode === 'l' && (
            <path d={buildAreaPath(normL, width, height)} fill="rgb(190, 190, 190)" opacity={0.8} />
          )}
        </svg>

      </div>

      {/* Scale bar — single line: 0  Shadows  85  Midtones  170  Highlights  255 */}
      <div className="flex items-center bg-[#111] rounded-b px-0.5 py-0.5 text-[8px] text-arc-text-3">
        <span className="font-mono shrink-0">0</span>
        <span className="flex-1 text-center text-[7px] text-arc-text-3/50 font-medium tracking-wider uppercase" style={{ width: `${(ZONE_SHADOWS_END / 255) * 100}%` }}>Shadows</span>
        <span className="font-mono shrink-0">{ZONE_SHADOWS_END}</span>
        <span className="flex-1 text-center text-[7px] text-arc-text-3/50 font-medium tracking-wider uppercase" style={{ width: `${((ZONE_HIGHLIGHTS_START - ZONE_SHADOWS_END) / 255) * 100}%` }}>Midtones</span>
        <span className="font-mono shrink-0">{ZONE_HIGHLIGHTS_START}</span>
        <span className="flex-1 text-center text-[7px] text-arc-text-3/50 font-medium tracking-wider uppercase" style={{ width: `${((255 - ZONE_HIGHLIGHTS_START) / 255) * 100}%` }}>Highlights</span>
        <span className="font-mono shrink-0">255</span>
      </div>

      {/* Statistics readout */}
      {activeStats && (
        <div className="mt-1.5 grid gap-px" style={{ gridTemplateColumns: activeStats.length > 1 ? `repeat(${activeStats.length}, 1fr)` : '1fr' }}>
          {activeStats.map(({ label, color, st }) => (
            <div key={label} className="rounded bg-[#111]/60 px-1.5 py-1">
              {activeStats.length > 1 && (
                <div className="text-[8px] font-bold mb-0.5" style={{ color }}>{label}</div>
              )}
              <div className="grid grid-cols-3 gap-x-2 text-[9px] font-mono leading-tight">
                <StatItem label="Mean" value={st.mean.toFixed(1)} />
                <StatItem label="Med" value={st.median.toString()} />
                <StatItem label="StdDev" value={st.stdDev.toFixed(1)} />
              </div>
              <div className="grid grid-cols-3 gap-x-2 text-[9px] font-mono leading-tight mt-0.5">
                <StatItem label="Shd" value={`${st.shadowsPct.toFixed(0)}%`} />
                <StatItem label="Mid" value={`${st.midtonesPct.toFixed(0)}%`} />
                <StatItem label="Hi" value={`${st.highlightsPct.toFixed(0)}%`} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="text-arc-text-3">{label} </span>
      <span className="text-arc-text-2">{value}</span>
    </div>
  );
}

function getActiveStats(
  mode: HistogramMode,
  stats: { r: ChannelStats; g: ChannelStats; b: ChannelStats; l: ChannelStats } | null,
): Array<{ label: string; color: string; st: ChannelStats }> | null {
  if (!stats) return null;
  switch (mode) {
    case 'rgb':
      return [
        { label: 'R', color: '#dc2828', st: stats.r },
        { label: 'G', color: '#28b428', st: stats.g },
        { label: 'B', color: '#3264f0', st: stats.b },
      ];
    case 'r': return [{ label: 'Red', color: '#dc2828', st: stats.r }];
    case 'g': return [{ label: 'Green', color: '#28b428', st: stats.g }];
    case 'b': return [{ label: 'Blue', color: '#3264f0', st: stats.b }];
    case 'l': return [{ label: 'Luminance', color: '#bebebe', st: stats.l }];
  }
}

function buildAreaPath(values: Float32Array, width: number, height: number): string {
  let d = `M 0 ${height}`;
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * width;
    const y = height - values[i] * height;
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${width} ${height} Z`;
  return d;
}

function modeAccent(mode: HistogramMode): string {
  switch (mode) {
    case 'r': return '#dc2828';
    case 'g': return '#28b428';
    case 'b': return '#3264f0';
    case 'l': return '#bebebe';
    default: return '';
  }
}
