'use client';

import { BarChart } from '@arc/shared/components';
import type { TopArtist } from '../../lib/marketTypes';

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function TopArtistsChart({ artists }: { artists: TopArtist[] }) {
  const data = artists.slice(0, 10).map((a) => ({
    label: a.full_name.length > 15 ? a.full_name.slice(0, 15) + '...' : a.full_name,
    value: a.total_volume_usd,
  }));

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Top Artists by Volume</h3>
      {data.length === 0 ? (
        <p className="text-xs text-arc-text-3 py-8 text-center">No artist data available.</p>
      ) : (
        <BarChart
          data={data}
          height={220}
          horizontal
          color="var(--arc-gold-1)"
          formatValue={formatUsd}
        />
      )}
    </div>
  );
}
