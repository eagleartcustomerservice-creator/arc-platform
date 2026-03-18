'use client';

import { useMemo, useId } from 'react';

/**
 * ARC Charts — Zero-dependency SVG chart primitives
 *
 * Gold-accented data visualization for the ARC design system.
 * All charts render as inline SVG with no external library dependencies.
 *
 * Components:
 *   - LineChart: Time-series / trend lines
 *   - BarChart: Categorical comparisons
 *   - DonutChart: Proportion / composition
 *   - Sparkline: Compact inline trend indicator
 *   - MiniBar: Single horizontal fill bar
 */

// ── Shared Types & Utilities ────────────────────────────────────────────

export interface DataPoint {
  label: string;
  value: number;
}

export interface SeriesPoint {
  x: number;
  y: number;
  label?: string;
}

const ARC_CHART_COLORS = [
  'var(--arc-gold-1)',
  'var(--arc-success)',
  'var(--arc-info)',
  'var(--arc-warning)',
  'var(--arc-danger)',
  '#8B7EC8',
  '#5FBDBA',
  '#C98C5A',
] as const;

function clamp(val: number, min: number, max: number) {
  return Math.min(Math.max(val, min), max);
}

function niceScale(min: number, max: number, ticks: number = 5): number[] {
  const range = max - min || 1;
  const roughStep = range / ticks;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const niceStep = [1, 2, 5, 10].map(f => f * magnitude).find(s => s >= roughStep) || roughStep;
  const niceMin = Math.floor(min / niceStep) * niceStep;
  const niceMax = Math.ceil(max / niceStep) * niceStep;
  const result: number[] = [];
  for (let v = niceMin; v <= niceMax; v += niceStep) result.push(Math.round(v * 1e10) / 1e10);
  return result;
}

function formatCompact(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

// ── LineChart ───────────────────────────────────────────────────────────

export interface LineChartProps {
  /** Data series (one or more lines) */
  series: { name: string; data: SeriesPoint[]; color?: string }[];
  /** Chart dimensions */
  width?: number;
  height?: number;
  /** Show grid lines */
  showGrid?: boolean;
  /** Show axis labels */
  showLabels?: boolean;
  /** Y-axis label formatter */
  formatY?: (val: number) => string;
  /** X-axis label formatter */
  formatX?: (val: number) => string;
  /** Show dots on data points */
  showDots?: boolean;
  /** Fill area under the line */
  fill?: boolean;
  className?: string;
}

export function LineChart({
  series,
  width = 400,
  height = 200,
  showGrid = true,
  showLabels = true,
  formatY = formatCompact,
  formatX,
  showDots = false,
  fill = false,
  className = '',
}: LineChartProps) {
  const id = useId();
  const padding = { top: 12, right: 16, bottom: showLabels ? 28 : 8, left: showLabels ? 48 : 8 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const { yTicks, xMin, xMax, yMin, yMax } = useMemo(() => {
    const allPoints = series.flatMap(s => s.data);
    const xs = allPoints.map(p => p.x);
    const ys = allPoints.map(p => p.y);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const yMin = Math.min(0, Math.min(...ys));
    const yMax = Math.max(...ys);
    return { yTicks: niceScale(yMin, yMax), xMin, xMax, yMin, yMax: niceScale(yMin, yMax).at(-1)! };
  }, [series]);

  const scaleX = (x: number) => padding.left + ((x - xMin) / (xMax - xMin || 1)) * chartW;
  const scaleY = (y: number) => padding.top + chartH - ((y - yMin) / (yMax - yMin || 1)) * chartH;

  return (
    <svg width={width} height={height} className={className} role="img" aria-label="Line chart">
      {/* Grid lines */}
      {showGrid && yTicks.map(tick => (
        <line key={tick} x1={padding.left} x2={width - padding.right}
          y1={scaleY(tick)} y2={scaleY(tick)}
          stroke="var(--arc-border-1)" strokeWidth="1" strokeDasharray="2 3" />
      ))}

      {/* Y-axis labels */}
      {showLabels && yTicks.map(tick => (
        <text key={tick} x={padding.left - 6} y={scaleY(tick)} textAnchor="end"
          dominantBaseline="middle" className="text-[0.625rem]" fill="var(--arc-text-3)">
          {formatY(tick)}
        </text>
      ))}

      {/* Series */}
      {series.map((s, si) => {
        const color = s.color || ARC_CHART_COLORS[si % ARC_CHART_COLORS.length];
        const sorted = [...s.data].sort((a, b) => a.x - b.x);
        const points = sorted.map(p => `${scaleX(p.x)},${scaleY(p.y)}`).join(' ');

        return (
          <g key={s.name}>
            {fill && (
              <polygon
                points={`${scaleX(sorted[0].x)},${scaleY(0)} ${points} ${scaleX(sorted.at(-1)!.x)},${scaleY(0)}`}
                fill={color} fillOpacity="0.1"
              />
            )}
            <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {showDots && sorted.map((p, pi) => (
              <circle key={pi} cx={scaleX(p.x)} cy={scaleY(p.y)} r="3" fill={color}>
                <title>{`${s.name}: ${formatY(p.y)}`}</title>
              </circle>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

// ── BarChart ────────────────────────────────────────────────────────────

export interface BarChartProps {
  data: DataPoint[];
  width?: number;
  height?: number;
  /** Orientation */
  horizontal?: boolean;
  /** Bar color (default: gold) */
  color?: string;
  /** Show value labels */
  showValues?: boolean;
  /** Y-axis label formatter */
  formatValue?: (val: number) => string;
  className?: string;
}

export function BarChart({
  data,
  width = 400,
  height = 200,
  horizontal = false,
  color = 'var(--arc-gold-1)',
  showValues = true,
  formatValue = formatCompact,
  className = '',
}: BarChartProps) {
  const padding = { top: 12, right: 16, bottom: horizontal ? 8 : 32, left: horizontal ? 80 : 48 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const maxVal = Math.max(...data.map(d => d.value), 0) || 1;

  if (horizontal) {
    const barHeight = Math.min(24, chartH / data.length - 4);
    const gap = (chartH - barHeight * data.length) / Math.max(data.length - 1, 1);

    return (
      <svg width={width} height={height} className={className} role="img" aria-label="Bar chart">
        {data.map((d, i) => {
          const y = padding.top + i * (barHeight + gap);
          const barW = (d.value / maxVal) * chartW;
          return (
            <g key={d.label}>
              <text x={padding.left - 8} y={y + barHeight / 2} textAnchor="end"
                dominantBaseline="middle" className="text-[0.6875rem]" fill="var(--arc-text-3)">
                {d.label}
              </text>
              <rect x={padding.left} y={y} width={barW} height={barHeight}
                fill={color} rx="3" opacity="0.85">
                <title>{`${d.label}: ${formatValue(d.value)}`}</title>
              </rect>
              {showValues && (
                <text x={padding.left + barW + 6} y={y + barHeight / 2}
                  dominantBaseline="middle" className="text-[0.625rem] font-medium" fill="var(--arc-text-2)">
                  {formatValue(d.value)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    );
  }

  // Vertical bars
  const barWidth = Math.min(32, chartW / data.length - 8);
  const gap = (chartW - barWidth * data.length) / Math.max(data.length + 1, 1);

  return (
    <svg width={width} height={height} className={className} role="img" aria-label="Bar chart">
      {/* Baseline */}
      <line x1={padding.left} x2={width - padding.right}
        y1={padding.top + chartH} y2={padding.top + chartH}
        stroke="var(--arc-border-1)" strokeWidth="1" />

      {data.map((d, i) => {
        const x = padding.left + gap + i * (barWidth + gap);
        const barH = (d.value / maxVal) * chartH;
        return (
          <g key={d.label}>
            <rect x={x} y={padding.top + chartH - barH} width={barWidth} height={barH}
              fill={color} rx="3" opacity="0.85">
              <title>{`${d.label}: ${formatValue(d.value)}`}</title>
            </rect>
            {showValues && (
              <text x={x + barWidth / 2} y={padding.top + chartH - barH - 6}
                textAnchor="middle" className="text-[0.625rem] font-medium" fill="var(--arc-text-2)">
                {formatValue(d.value)}
              </text>
            )}
            <text x={x + barWidth / 2} y={padding.top + chartH + 14}
              textAnchor="middle" className="text-[0.625rem]" fill="var(--arc-text-3)">
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ── DonutChart ──────────────────────────────────────────────────────────

export interface DonutChartProps {
  data: DataPoint[];
  /** Outer diameter */
  size?: number;
  /** Ring thickness (0-1 fraction of radius) */
  thickness?: number;
  /** Center label */
  centerLabel?: string;
  /** Center value */
  centerValue?: string;
  /** Colors per segment */
  colors?: string[];
  className?: string;
}

export function DonutChart({
  data,
  size = 160,
  thickness = 0.35,
  centerLabel,
  centerValue,
  colors = [...ARC_CHART_COLORS],
  className = '',
}: DonutChartProps) {
  const total = data.reduce((sum, d) => sum + d.value, 0) || 1;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size / 2 - 2;
  const innerR = outerR * (1 - thickness);

  let cumulativeAngle = -Math.PI / 2; // Start at top

  const segments = data.map((d, i) => {
    const angle = (d.value / total) * Math.PI * 2;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + angle;
    cumulativeAngle = endAngle;

    const largeArc = angle > Math.PI ? 1 : 0;

    const outerStart = { x: cx + outerR * Math.cos(startAngle), y: cy + outerR * Math.sin(startAngle) };
    const outerEnd = { x: cx + outerR * Math.cos(endAngle), y: cy + outerR * Math.sin(endAngle) };
    const innerStart = { x: cx + innerR * Math.cos(endAngle), y: cy + innerR * Math.sin(endAngle) };
    const innerEnd = { x: cx + innerR * Math.cos(startAngle), y: cy + innerR * Math.sin(startAngle) };

    const path = [
      `M ${outerStart.x} ${outerStart.y}`,
      `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
      `L ${innerStart.x} ${innerStart.y}`,
      `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerEnd.x} ${innerEnd.y}`,
      'Z',
    ].join(' ');

    return { path, color: colors[i % colors.length], label: d.label, value: d.value, pct: ((d.value / total) * 100).toFixed(1) };
  });

  return (
    <svg width={size} height={size} className={className} role="img" aria-label="Donut chart">
      {segments.map((seg, i) => (
        <path key={i} d={seg.path} fill={seg.color} opacity="0.85" stroke="var(--arc-bg-2)" strokeWidth="1.5">
          <title>{`${seg.label}: ${formatCompact(seg.value)} (${seg.pct}%)`}</title>
        </path>
      ))}
      {(centerLabel || centerValue) && (
        <>
          {centerValue && (
            <text x={cx} y={centerLabel ? cy - 4 : cy} textAnchor="middle"
              dominantBaseline="middle" className="text-[1.125rem] font-bold" fill="var(--arc-text-1)">
              {centerValue}
            </text>
          )}
          {centerLabel && (
            <text x={cx} y={centerValue ? cy + 14 : cy} textAnchor="middle"
              dominantBaseline="middle" className="text-[0.625rem] uppercase tracking-wider" fill="var(--arc-text-3)">
              {centerLabel}
            </text>
          )}
        </>
      )}
    </svg>
  );
}

// ── Sparkline ───────────────────────────────────────────────────────────

export interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
  fill?: boolean;
  className?: string;
}

export function Sparkline({
  data,
  width = 80,
  height = 24,
  color = 'var(--arc-gold-1)',
  fill = true,
  className = '',
}: SparklineProps) {
  if (data.length < 2) return null;

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pad = 2;

  const points = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (v - min) / range) * (height - pad * 2);
    return `${x},${y}`;
  }).join(' ');

  return (
    <svg width={width} height={height} className={className} role="img" aria-label="Sparkline">
      {fill && (
        <polygon
          points={`${pad},${height - pad} ${points} ${width - pad},${height - pad}`}
          fill={color}
          fillOpacity="0.1"
        />
      )}
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ── MiniBar ─────────────────────────────────────────────────────────────

export interface MiniBarProps {
  /** Value (0–100 or absolute) */
  value: number;
  /** Max value (default 100) */
  max?: number;
  /** Label text */
  label?: string;
  /** Show percentage text */
  showValue?: boolean;
  /** Bar color */
  color?: string;
  /** Height */
  height?: number;
  className?: string;
}

export function MiniBar({
  value,
  max = 100,
  label,
  showValue = true,
  color = 'var(--arc-gold-1)',
  height = 6,
  className = '',
}: MiniBarProps) {
  const pct = clamp((value / max) * 100, 0, 100);

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {(label || showValue) && (
        <div className="flex items-center justify-between">
          {label && <span className="text-[0.75rem] text-arc-text-2">{label}</span>}
          {showValue && <span className="text-[0.75rem] font-medium tabular-nums text-arc-text-1">{Math.round(pct)}%</span>}
        </div>
      )}
      <div
        className="w-full rounded-full overflow-hidden"
        style={{ height, background: 'var(--arc-bg-3)' }}
        role="progressbar"
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label || 'Progress'}
      >
        <div
          className="h-full rounded-full transition-all duration-[var(--arc-transition-base)]"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  );
}

// ── Chart Legend ─────────────────────────────────────────────────────────

export interface ChartLegendProps {
  items: { label: string; color: string; value?: string }[];
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

export function ChartLegend({ items, orientation = 'horizontal', className = '' }: ChartLegendProps) {
  return (
    <div className={[
      orientation === 'horizontal' ? 'flex flex-wrap gap-x-4 gap-y-1' : 'flex flex-col gap-1.5',
      className,
    ].join(' ')} role="list" aria-label="Chart legend">
      {items.map((item) => (
        <div key={item.label} className="inline-flex items-center gap-1.5" role="listitem">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: item.color }} />
          <span className="text-[0.75rem] text-arc-text-2">{item.label}</span>
          {item.value && <span className="text-[0.75rem] font-medium text-arc-text-1 tabular-nums">{item.value}</span>}
        </div>
      ))}
    </div>
  );
}

export default { LineChart, BarChart, DonutChart, Sparkline, MiniBar, ChartLegend };
