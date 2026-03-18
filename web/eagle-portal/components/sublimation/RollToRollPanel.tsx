'use client';

import { useState, useEffect } from 'react';

// ── Types ────────────────────────────────────────────────────────────────────

type RepeatType = 'straight' | 'half_drop' | 'brick';

interface RollToRollConfig {
  tileWidthIn: number;
  tileHeightIn: number;
  repeatType: RepeatType;
  totalLengthYards: number;
}

interface RollToRollPanelProps {
  imageUrl: string | null;
  imageW: number;
  imageH: number;
  dpi: number;
  onConfigChange: (config: RollToRollConfig) => void;
}

// ── Constants ────────────────────────────────────────────────────────────────

const REPEAT_OPTIONS: { value: RepeatType; label: string }[] = [
  { value: 'straight', label: 'Straight' },
  { value: 'half_drop', label: 'Half-Drop' },
  { value: 'brick', label: 'Brick' },
];

// ── Repeat Pattern Icon ──────────────────────────────────────────────────────

function RepeatPatternIcon({ type, active }: { type: RepeatType; active: boolean }) {
  const color = active ? '#f77f00' : 'currentColor';
  const cellW = 12;
  const cellH = 12;
  const gap = 2;

  const cells: { x: number; y: number }[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      let x = col * (cellW + gap);
      let y = row * (cellH + gap);

      if (type === 'half_drop' && col % 2 === 1) {
        y += (cellH + gap) / 2;
      } else if (type === 'brick' && row % 2 === 1) {
        x += (cellW + gap) / 2;
      }

      cells.push({ x, y });
    }
  }

  const viewW = 3 * cellW + 2 * gap + (type === 'brick' ? (cellW + gap) / 2 : 0);
  const viewH = 3 * cellH + 2 * gap + (type === 'half_drop' ? (cellH + gap) / 2 : 0);

  return (
    <svg
      viewBox={`0 0 ${viewW} ${viewH}`}
      className="w-8 h-8"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {cells.map((c, i) => (
        <rect
          key={i}
          x={c.x}
          y={c.y}
          width={cellW}
          height={cellH}
          rx={1}
          stroke={color}
          strokeWidth={1}
          fill={active ? `${color}20` : 'transparent'}
        />
      ))}
    </svg>
  );
}

// ── Component ────────────────────────────────────────────────────────────────

export function RollToRollPanel({ imageUrl, imageW, imageH, dpi, onConfigChange }: RollToRollPanelProps) {
  const defaultW = dpi > 0 && imageW > 0 ? parseFloat((imageW / dpi).toFixed(2)) : 12;
  const defaultH = dpi > 0 && imageH > 0 ? parseFloat((imageH / dpi).toFixed(2)) : 12;

  const [tileWidthIn, setTileWidthIn] = useState(defaultW);
  const [tileHeightIn, setTileHeightIn] = useState(defaultH);
  const [repeatType, setRepeatType] = useState<RepeatType>('straight');
  const [totalLengthYards, setTotalLengthYards] = useState(1);

  // Re-derive defaults when image / DPI changes
  useEffect(() => {
    if (dpi > 0 && imageW > 0) {
      setTileWidthIn(parseFloat((imageW / dpi).toFixed(2)));
    }
    if (dpi > 0 && imageH > 0) {
      setTileHeightIn(parseFloat((imageH / dpi).toFixed(2)));
    }
  }, [imageW, imageH, dpi]);

  // Emit config on changes
  useEffect(() => {
    onConfigChange({ tileWidthIn, tileHeightIn, repeatType, totalLengthYards });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileWidthIn, tileHeightIn, repeatType, totalLengthYards]);

  // Build background style for the 3x3 tile preview
  function tilePreviewStyle(): React.CSSProperties {
    if (!imageUrl) return {};

    const tileSizePx = 100; // Each tile = 100px in the preview
    const tileW = tileSizePx;
    const tileH = tileHeightIn > 0 ? tileSizePx * (tileHeightIn / tileWidthIn) : tileSizePx;

    const base: React.CSSProperties = {
      backgroundImage: `url(${imageUrl})`,
      backgroundRepeat: 'repeat',
      backgroundSize: `${tileW}px ${tileH}px`,
    };

    if (repeatType === 'half_drop') {
      // Two layers: even columns normal, odd columns offset 50% vertically
      return {
        backgroundImage: `url(${imageUrl}), url(${imageUrl})`,
        backgroundRepeat: 'repeat',
        backgroundSize: `${tileW * 2}px ${tileH}px`,
        backgroundPosition: `0 0, ${tileW}px ${tileH / 2}px`,
      };
    }

    if (repeatType === 'brick') {
      // Two layers: even rows normal, odd rows offset 50% horizontally
      return {
        backgroundImage: `url(${imageUrl}), url(${imageUrl})`,
        backgroundRepeat: 'repeat',
        backgroundSize: `${tileW}px ${tileH * 2}px`,
        backgroundPosition: `0 0, ${tileW / 2}px ${tileH}px`,
      };
    }

    return base;
  }

  return (
    <div className="space-y-4">
      {/* ── Tile Dimensions ────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
          Tile Dimensions
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-[10px] text-arc-text-3">Width (in)</label>
            <input
              type="number"
              min={0.5}
              max={64}
              step={0.25}
              value={tileWidthIn}
              onChange={(e) => setTileWidthIn(parseFloat(e.target.value) || 0.5)}
              className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-xs font-mono text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[10px] text-arc-text-3">Height (in)</label>
            <input
              type="number"
              min={0.5}
              max={64}
              step={0.25}
              value={tileHeightIn}
              onChange={(e) => setTileHeightIn(parseFloat(e.target.value) || 0.5)}
              className="w-full rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-xs font-mono text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
            />
          </div>
        </div>
      </div>

      {/* ── Repeat Type ───────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
          Repeat Type
        </p>
        <div className="flex gap-2">
          {REPEAT_OPTIONS.map((opt) => {
            const active = repeatType === opt.value;
            return (
              <button
                key={opt.value}
                onClick={() => setRepeatType(opt.value)}
                className={`flex flex-col items-center gap-1.5 rounded-lg border px-4 py-3 transition-all flex-1 ${
                  active
                    ? 'border-[#f77f00] bg-[#f77f00]/5 ring-1 ring-[#f77f00]/20'
                    : 'border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2'
                }`}
              >
                <RepeatPatternIcon type={opt.value} active={active} />
                <span className={`text-[10px] font-medium ${active ? 'text-[#f77f00]' : 'text-arc-text-2'}`}>
                  {opt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Total Length ───────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
          Total Length
        </p>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0.1}
            max={100}
            step={0.1}
            value={totalLengthYards}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setTotalLengthYards(Math.max(0.1, Math.min(100, isNaN(v) ? 0.1 : v)));
            }}
            className="w-28 rounded-lg border border-arc-border-1 bg-arc-bg-1 px-3 py-2 text-xs font-mono text-arc-text-1 focus:border-[#f77f00] focus:outline-none focus:ring-1 focus:ring-[#f77f00]"
          />
          <span className="text-xs text-arc-text-3">yards</span>
        </div>
      </div>

      {/* ── 3x3 Tile Preview ──────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
          Tile Preview
        </p>
        <div
          className="rounded-lg border border-arc-border-1 overflow-hidden"
          style={{ aspectRatio: '1', maxWidth: 360 }}
        >
          {imageUrl ? (
            <div className="w-full h-full" style={tilePreviewStyle()} />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-arc-bg-1">
              <span className="text-xs text-arc-text-3">Upload an image to preview tiling</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
