'use client';

import { DonutChart } from '@arc/shared/components/Chart';

interface Holding {
  title: string;
  value: number;
}

interface PortfolioChartProps {
  holdings: Holding[];
  totalValue: number;
}

const COLORS = ['#10b981', '#059669', '#34d399', '#6ee7b7', '#a7f3d0', '#047857', '#065f46'];

export function PortfolioChart({ holdings, totalValue }: PortfolioChartProps) {
  const data = holdings.map((h) => ({ label: h.title, value: h.value }));

  const formatVal = (v: number) => {
    if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `$${(v / 1_000).toFixed(1)}K`;
    return `$${v.toFixed(0)}`;
  };

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Portfolio</h3>
      <div className="flex items-center justify-center">
        <DonutChart
          data={data}
          size={180}
          centerLabel="Total Value"
          centerValue={formatVal(totalValue)}
          colors={COLORS}
        />
      </div>
    </div>
  );
}
