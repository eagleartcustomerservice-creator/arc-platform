'use client';

import type { InviteStats } from '../../lib/invitationTypes';

interface Props {
  stats: InviteStats | null;
}

export function InviteStatsCard({ stats }: Props) {
  if (!stats) return null;

  const items = [
    { label: 'Total Sent', value: stats.total_sent, color: 'text-arc-text-1' },
    { label: 'Accepted', value: stats.accepted, color: 'text-arc-success' },
    { label: 'Pending', value: stats.pending, color: 'text-amber-400' },
    { label: 'Expired', value: stats.expired, color: 'text-arc-text-3' },
  ];

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Invitation Stats</h3>
      <div className="grid grid-cols-2 gap-4">
        {items.map((item) => (
          <div key={item.label}>
            <p className={`text-lg font-bold ${item.color}`}>{item.value}</p>
            <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wide">{item.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
