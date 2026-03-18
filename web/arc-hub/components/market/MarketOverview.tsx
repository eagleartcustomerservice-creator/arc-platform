'use client';

import type { MarketOverview as MarketOverviewData } from '../../lib/marketTypes';

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function KpiCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 px-5 py-4">
      <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">{label}</p>
      <p className="text-2xl font-bold text-arc-text-1 mt-1 font-display">{typeof value === 'number' ? value.toLocaleString() : value}</p>
    </div>
  );
}

export function MarketOverview({ data }: { data: MarketOverviewData | null }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard label="Total Volume" value={data ? formatUsd(data.total_volume_usd) : '\u2014'} />
      <KpiCard label="Active Listings" value={data?.active_listings ?? '\u2014'} />
      <KpiCard label="Total Sales" value={data?.total_sales ?? '\u2014'} />
      <KpiCard label="Avg Sale Price" value={data ? formatUsd(data.avg_sale_price_usd) : '\u2014'} />
    </div>
  );
}
