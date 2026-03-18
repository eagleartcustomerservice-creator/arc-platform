'use client';

import { useState, useMemo } from 'react';

interface PricePoint {
  timestamp: string;
  price: number;
  volume?: number;
}

interface PriceChartProps {
  data: PricePoint[];
}

type Period = '1H' | '1D' | '1W';

export function PriceChart({ data }: PriceChartProps) {
  const [period, setPeriod] = useState<Period>('1D');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const filtered = useMemo(() => {
    if (data.length === 0) return [];
    const now = Date.now();
    const cutoffs: Record<Period, number> = {
      '1H': 60 * 60 * 1000,
      '1D': 24 * 60 * 60 * 1000,
      '1W': 7 * 24 * 60 * 60 * 1000,
    };
    const cutoff = now - cutoffs[period];
    return data.filter((p) => new Date(p.timestamp).getTime() >= cutoff);
  }, [data, period]);

  const prices = filtered.map((p) => p.price);
  const minP = Math.min(...prices, 0);
  const maxP = Math.max(...prices, 1);
  const range = maxP - minP || 1;

  const priceChange = prices.length >= 2 ? prices[prices.length - 1] - prices[0] : 0;
  const priceChangePct = prices.length >= 2 && prices[0] !== 0 ? (priceChange / prices[0]) * 100 : 0;
  const isPositive = priceChange >= 0;

  const W = 400;
  const H = 160;
  const PAD = 4;

  const points = filtered.map((p, i) => {
    const x = PAD + (i / Math.max(filtered.length - 1, 1)) * (W - PAD * 2);
    const y = H - PAD - ((p.price - minP) / range) * (H - PAD * 2);
    return { x, y, ...p };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
  const areaPath = linePath + ` L${points[points.length - 1]?.x ?? W},${H} L${points[0]?.x ?? 0},${H} Z`;

  const hovered = hoverIdx !== null ? points[hoverIdx] : null;
  const lineColor = isPositive ? 'var(--exchange-accent)' : '#ef4444';

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">Price</h3>
          {prices.length >= 2 && (
            <span className={`text-xs font-medium tabular-nums ${isPositive ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
              {isPositive ? '+' : ''}{priceChangePct.toFixed(2)}%
            </span>
          )}
        </div>
        <div className="flex gap-1">
          {(['1H', '1D', '1W'] as Period[]).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-2 py-0.5 text-[10px] font-semibold rounded-[var(--arc-radius-small)] transition-colors ${
                period === p
                  ? 'bg-[var(--exchange-accent-dim)] text-[var(--exchange-accent)] border border-[var(--exchange-accent-border)]'
                  : 'text-arc-text-3 hover:text-arc-text-1 border border-transparent'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {filtered.length < 2 ? (
        <div className="flex items-center justify-center h-40 text-xs text-arc-text-3">
          No price data for this period
        </div>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-40"
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={lineColor} stopOpacity="0.3" />
                <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill="url(#areaFill)" />
            <path d={linePath} fill="none" stroke={lineColor} strokeWidth="2" strokeLinejoin="round" />
            {/* Invisible hit areas */}
            {points.map((p, i) => (
              <rect
                key={i}
                x={p.x - (W / points.length) / 2}
                y={0}
                width={W / points.length}
                height={H}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            ))}
            {hovered && (
              <>
                <line x1={hovered.x} y1={0} x2={hovered.x} y2={H} stroke={lineColor} strokeWidth="1" strokeDasharray="3 3" opacity="0.5" />
                <circle cx={hovered.x} cy={hovered.y} r="4" fill={lineColor} stroke="white" strokeWidth="2" />
              </>
            )}
          </svg>
          {hovered && (
            <div
              className="absolute top-0 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] px-2 py-1 text-[10px] pointer-events-none shadow-lg"
              style={{ left: Math.min(hovered.x, W - 80) }}
            >
              <p className="text-arc-text-1 font-medium tabular-nums">${hovered.price.toFixed(2)}</p>
              {hovered.volume !== undefined && (
                <p className="text-arc-text-3">Vol: {hovered.volume}</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
