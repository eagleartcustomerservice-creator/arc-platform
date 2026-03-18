'use client';

import type { PortfolioData } from '../../lib/collectorTypes';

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

export function PortfolioSummary({ data }: { data: PortfolioData | null }) {
  const uniqueArtists = data
    ? new Set(data.holdings.map((h) => h.creator_name).filter(Boolean)).size
    : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard label="Portfolio Value" value={data ? formatUsd(data.total_value_usd) : '\u2014'} />
      <KpiCard label="Tokens Held" value={data?.token_count ?? '\u2014'} />
      <KpiCard label="Unique Artists" value={data ? uniqueArtists : '\u2014'} />
      <KpiCard label="Watchlist" value={data?.watchlist.length ?? '\u2014'} />
    </div>
  );
}
