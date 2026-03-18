'use client';

import { LineChart } from '@arc/shared/components';
import type { DailyTrend } from '../../lib/marketTypes';

export function VolumeTrendChart({ trends }: { trends: DailyTrend[] }) {
  const series = [{
    name: 'Volume (USD)',
    data: trends.map((t, i) => ({ x: i, y: t.volume_usd, label: t.date.slice(5) })),
    color: 'var(--arc-gold-1)',
  }];

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Sales Volume Trend</h3>
      {trends.length === 0 ? (
        <p className="text-xs text-arc-text-3 py-8 text-center">No sales data available.</p>
      ) : (
        <LineChart
          series={series}
          height={220}
          showGrid
          showLabels
          showDots={trends.length <= 30}
          fill
        />
      )}
    </div>
  );
}
