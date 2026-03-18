'use client';

import type { ProgramStats } from '../../lib/foundingArtistTypes';

interface Props {
  stats: ProgramStats | null;
}

export function ProgramStatsCard({ stats }: Props) {
  if (!stats) return null;

  const items = [
    { label: 'Total Enrolled', value: stats.total_enrolled, color: 'text-arc-text-1' },
    { label: 'Founding', value: stats.founding_count, color: 'text-arc-gold-1' },
    { label: 'Pioneer', value: stats.pioneer_count, color: 'text-purple-400' },
    { label: 'Established', value: stats.established_count, color: 'text-arc-info' },
    { label: 'Emerging', value: stats.emerging_count, color: 'text-arc-text-3' },
    { label: 'Milestones', value: stats.total_milestones, color: 'text-arc-success' },
  ];

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Program Overview</h3>
      <div className="grid grid-cols-3 gap-3">
        {items.map((item) => (
          <div key={item.label} className="text-center">
            <p className={`text-lg font-bold ${item.color}`}>{item.value}</p>
            <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wide">{item.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
