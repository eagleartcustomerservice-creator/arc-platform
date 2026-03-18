'use client';

import type { LicensingStats } from '../../lib/licensingTypes';

interface Props {
  stats: LicensingStats | null;
}

export function LicensingStatsBar({ stats }: Props) {
  if (!stats) return null;

  const items = [
    { label: 'Active Rights', value: stats.active_rights.toLocaleString() },
    { label: 'Total Rights', value: stats.total_rights.toLocaleString() },
    { label: 'Assets Licensed', value: stats.assets_with_rights.toLocaleString() },
    { label: 'Total Fees', value: `$${stats.total_base_fees.toLocaleString()}` },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {items.map((item) => (
        <div key={item.label} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 text-center">
          <p className="text-lg font-bold text-arc-text-1">{item.value}</p>
          <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wide mt-0.5">{item.label}</p>
        </div>
      ))}
    </div>
  );
}
