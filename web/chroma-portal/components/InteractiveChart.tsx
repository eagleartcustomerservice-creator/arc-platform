'use client';

/**
 * Interactive Chart Component
 *
 * Beautiful, interactive charts built from scratch with SVG
 * No dependencies - pure performance!
 */

import { useState, useRef, useEffect } from 'react';

interface ChartDataPoint {
  label: string;
  value: number;
  color?: string;
}

interface InteractiveChartProps {
  data: ChartDataPoint[];
  type: 'line' | 'bar' | 'area' | 'pie';
  title?: string;
  height?: number;
  showGrid?: boolean;
  showTooltip?: boolean;
  animated?: boolean;
}

export function InteractiveChart({
  data,
  type,
  title,
  height = 300,
  showGrid = true,
  showTooltip = true,
  animated = true,
}: InteractiveChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement>(null);

  const maxValue = Math.max(...data.map(d => d.value));
  const minValue = Math.min(...data.map(d => d.value), 0);
  const range = maxValue - minValue;

  const padding = { top: 20, right: 20, bottom: 40, left: 50 };
  const chartWidth = 800;
  const chartHeight = height - padding.top - padding.bottom;
  const chartWidthInner = chartWidth - padding.left - padding.right;

  // Scale functions
  const scaleY = (value: number) => {
    return chartHeight - ((value - minValue) / range) * chartHeight;
  };

  const scaleX = (index: number) => {
    return (index / (data.length - 1)) * chartWidthInner;
  };

  // Render different chart types
  const renderLineChart = () => {
    const points = data.map((d, i) => ({
      x: padding.left + scaleX(i),
      y: padding.top + scaleY(d.value),
    }));

    const pathD = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
      .join(' ');

    const areaPathD = `${pathD} L ${points[points.length - 1].x} ${padding.top + chartHeight} L ${points[0].x} ${padding.top + chartHeight} Z`;

    return (
      <>
        {/* Area fill */}
        {type === 'area' && (
          <path
            d={areaPathD}
            fill="url(#areaGradient)"
            opacity="0.3"
            className={animated ? 'animate-fade-in' : ''}
          />
        )}

        {/* Line */}
        <path
          d={pathD}
          fill="none"
          stroke="#3b82f6"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={animated ? 'animate-draw-line' : ''}
        />

        {/* Data points */}
        {points.map((point, i) => (
          <g key={i}>
            <circle
              cx={point.x}
              cy={point.y}
              r={hoveredIndex === i ? 6 : 4}
              fill="#3b82f6"
              stroke="white"
              strokeWidth="2"
              onMouseEnter={(e) => handlePointHover(i, e)}
              onMouseLeave={() => setHoveredIndex(null)}
              className="cursor-pointer transition-all"
              style={{
                transform: hoveredIndex === i ? 'scale(1.2)' : 'scale(1)',
                transformOrigin: `${point.x}px ${point.y}px`,
              }}
            />
          </g>
        ))}
      </>
    );
  };

  const renderBarChart = () => {
    const barWidth = (chartWidthInner / data.length) * 0.7;
    const barSpacing = (chartWidthInner / data.length) * 0.3;

    return (
      <>
        {data.map((d, i) => {
          const x = padding.left + (i * chartWidthInner) / data.length + barSpacing / 2;
          const barHeight = ((d.value - minValue) / range) * chartHeight;
          const y = padding.top + chartHeight - barHeight;

          return (
            <g key={i}>
              <rect
                x={x}
                y={animated ? padding.top + chartHeight : y}
                width={barWidth}
                height={animated ? 0 : barHeight}
                fill={d.color || '#3b82f6'}
                rx="4"
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="cursor-pointer transition-all"
                opacity={hoveredIndex === null || hoveredIndex === i ? 1 : 0.5}
                style={{
                  animation: animated ? `growBar 0.6s ease-out ${i * 0.1}s forwards` : 'none',
                }}
              />
            </g>
          );
        })}
      </>
    );
  };

  const renderPieChart = () => {
    const total = data.reduce((sum, d) => sum + d.value, 0);
    const centerX = chartWidth / 2;
    const centerY = (height - 60) / 2;
    const radius = Math.min(chartWidth, height - 60) / 3;

    let currentAngle = -Math.PI / 2;

    return (
      <g>
        {data.map((d, i) => {
          const sliceAngle = (d.value / total) * 2 * Math.PI;
          const endAngle = currentAngle + sliceAngle;

          const x1 = centerX + radius * Math.cos(currentAngle);
          const y1 = centerY + radius * Math.sin(currentAngle);
          const x2 = centerX + radius * Math.cos(endAngle);
          const y2 = centerY + radius * Math.sin(endAngle);

          const largeArc = sliceAngle > Math.PI ? 1 : 0;

          const pathD = [
            `M ${centerX} ${centerY}`,
            `L ${x1} ${y1}`,
            `A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2}`,
            'Z',
          ].join(' ');

          const midAngle = currentAngle + sliceAngle / 2;
          const labelRadius = radius * 0.7;
          const labelX = centerX + labelRadius * Math.cos(midAngle);
          const labelY = centerY + labelRadius * Math.sin(midAngle);

          const percentage = ((d.value / total) * 100).toFixed(1);

          const slice = (
            <g key={i}>
              <path
                d={pathD}
                fill={d.color || `hsl(${(i * 360) / data.length}, 70%, 60%)`}
                stroke="white"
                strokeWidth="2"
                onMouseEnter={(e) => handlePointHover(i, e)}
                onMouseLeave={() => setHoveredIndex(null)}
                className="cursor-pointer transition-all"
                opacity={hoveredIndex === null || hoveredIndex === i ? 1 : 0.7}
                style={{
                  transform: hoveredIndex === i ? 'scale(1.05)' : 'scale(1)',
                  transformOrigin: `${centerX}px ${centerY}px`,
                }}
              />
              <text
                x={labelX}
                y={labelY}
                textAnchor="middle"
                fill="white"
                fontSize="14"
                fontWeight="bold"
                pointerEvents="none"
              >
                {percentage}%
              </text>
            </g>
          );

          currentAngle = endAngle;
          return slice;
        })}
      </g>
    );
  };

  const handlePointHover = (index: number, event: React.MouseEvent) => {
    setHoveredIndex(index);
    if (svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      setTooltipPos({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
    }
  };

  return (
    <div className="relative">
      {title && (
        <h3 className="text-lg font-semibold mb-4 text-arc-text-1">{title}</h3>
      )}

      <svg
        ref={svgRef}
        width="100%"
        height={height}
        viewBox={`0 0 ${chartWidth} ${height}`}
        className="overflow-visible"
      >
        {/* Gradients */}
        <defs>
          <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Grid lines (for line/bar charts) */}
        {showGrid && type !== 'pie' && (
          <g opacity="0.2">
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
              const y = padding.top + chartHeight * ratio;
              return (
                <line
                  key={i}
                  x1={padding.left}
                  y1={y}
                  x2={padding.left + chartWidthInner}
                  y2={y}
                  stroke="#94a3b8"
                  strokeWidth="1"
                  strokeDasharray="4 4"
                />
              );
            })}
          </g>
        )}

        {/* Render chart based on type */}
        {type === 'line' && renderLineChart()}
        {type === 'area' && renderLineChart()}
        {type === 'bar' && renderBarChart()}
        {type === 'pie' && renderPieChart()}

        {/* Y-axis labels (for line/bar charts) */}
        {type !== 'pie' && (
          <g>
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
              const value = maxValue - range * ratio;
              const y = padding.top + chartHeight * ratio;
              return (
                <text
                  key={i}
                  x={padding.left - 10}
                  y={y}
                  textAnchor="end"
                  fill="#64748b"
                  fontSize="12"
                  dominantBaseline="middle"
                >
                  {value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(0)}
                </text>
              );
            })}
          </g>
        )}

        {/* X-axis labels (for line/bar charts) */}
        {type !== 'pie' && (
          <g>
            {data.map((d, i) => {
              const x = padding.left + scaleX(i);
              return (
                <text
                  key={i}
                  x={x}
                  y={height - 10}
                  textAnchor="middle"
                  fill="#64748b"
                  fontSize="12"
                >
                  {d.label}
                </text>
              );
            })}
          </g>
        )}

        {/* Legend for pie chart */}
        {type === 'pie' && (
          <g transform={`translate(${chartWidth - 150}, 20)`}>
            {data.map((d, i) => (
              <g key={i} transform={`translate(0, ${i * 25})`}>
                <rect
                  width="16"
                  height="16"
                  rx="4"
                  fill={d.color || `hsl(${(i * 360) / data.length}, 70%, 60%)`}
                />
                <text x="24" y="12" fontSize="14" fill="#374151">
                  {d.label}
                </text>
              </g>
            ))}
          </g>
        )}
      </svg>

      {/* Tooltip */}
      {showTooltip && hoveredIndex !== null && (
        <div
          className="absolute bg-arc-bg-1 text-white px-3 py-2 rounded-[var(--arc-radius-button)] text-sm font-medium shadow-[var(--arc-shadow-card-hover)] pointer-events-none z-10"
          style={{
            left: tooltipPos.x + 10,
            top: tooltipPos.y - 10,
            transform: 'translateY(-100%)',
          }}
        >
          <div className="font-semibold">{data[hoveredIndex].label}</div>
          <div className="text-arc-info">{data[hoveredIndex].value.toLocaleString()}</div>
        </div>
      )}

      <style jsx>{`
        @keyframes growBar {
          from {
            height: 0;
            y: ${padding.top + chartHeight};
          }
          to {
            height: var(--final-height);
            y: var(--final-y);
          }
        }

        @keyframes fade-in {
          from {
            opacity: 0;
          }
          to {
            opacity: 0.3;
          }
        }

        @keyframes draw-line {
          from {
            stroke-dasharray: 1000;
            stroke-dashoffset: 1000;
          }
          to {
            stroke-dasharray: 1000;
            stroke-dashoffset: 0;
          }
        }

        .animate-fade-in {
          animation: fade-in 0.8s ease-out forwards;
        }

        .animate-draw-line {
          animation: draw-line 1.5s ease-out forwards;
        }
      `}</style>
    </div>
  );
}
