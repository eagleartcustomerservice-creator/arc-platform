'use client';

import { LineChart } from '@arc/shared/components/Chart';
import { Card } from '@arc/shared/components/Card';
import type { DataPoint } from '@arc/shared/components/Chart';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface UsageChartProps {
  /** Data points with label (e.g. date string) and value (request count). */
  data: DataPoint[];
  /** Optional title above the chart. */
  title?: string;
  /** Chart height in pixels. Defaults to 240. */
  height?: number;
  className?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Usage area chart for the developer dashboard.
 *
 * Uses the shared zero-dependency SVG `LineChart` component with area fill
 * enabled. Renders inside a Card surface with an optional title.
 */
export function UsageChart({
  data,
  title = 'Request Volume',
  height = 240,
  className = '',
}: UsageChartProps) {
  // Convert DataPoint[] to the series format LineChart expects
  const series = [
    {
      name: 'Requests',
      data: data.map((d, i) => ({ x: i, y: d.value, label: d.label })),
      color: '#4A7FB5',
    },
  ];

  // Format X-axis labels from the data point labels
  const formatX = (val: number) => {
    const idx = Math.round(val);
    return data[idx]?.label ?? '';
  };

  return (
    <Card padding="md" className={className}>
      {title && (
        <p className="text-[0.75rem] font-medium text-arc-text-3 uppercase tracking-wide mb-4">
          {title}
        </p>
      )}
      <div className="w-full overflow-x-auto">
        <LineChart
          series={series}
          width={640}
          height={height}
          fill
          showDots
          showGrid
          showLabels
          formatX={formatX}
        />
      </div>
    </Card>
  );
}

export default UsageChart;
