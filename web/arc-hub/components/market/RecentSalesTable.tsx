'use client';

import type { DailyTrend } from '../../lib/marketTypes';

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function RecentSalesTable({ trends }: { trends: DailyTrend[] }) {
  const recent = [...trends].reverse().slice(0, 14);

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      <div className="px-4 py-3 border-b border-arc-border-1">
        <h3 className="text-sm font-semibold text-arc-text-1">Daily Sales Summary</h3>
      </div>
      {recent.length === 0 ? (
        <p className="text-xs text-arc-text-3 py-8 text-center">No recent sales.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-border-1 text-arc-text-3 text-[0.6875rem] uppercase tracking-wider">
                <th className="px-4 py-2 text-left font-medium">Date</th>
                <th className="px-4 py-2 text-right font-medium">Sales</th>
                <th className="px-4 py-2 text-right font-medium">Volume</th>
                <th className="px-4 py-2 text-right font-medium">Avg Price</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((t) => (
                <tr key={t.date} className="border-b border-arc-border-1 hover:bg-arc-bg-2/50 transition-colors">
                  <td className="px-4 py-2 text-arc-text-2">{t.date}</td>
                  <td className="px-4 py-2 text-right text-arc-text-1 font-medium tabular-nums">{t.sale_count}</td>
                  <td className="px-4 py-2 text-right text-arc-gold-1 font-medium tabular-nums">{formatUsd(t.volume_usd)}</td>
                  <td className="px-4 py-2 text-right text-arc-text-2 tabular-nums">{formatUsd(t.avg_price_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
