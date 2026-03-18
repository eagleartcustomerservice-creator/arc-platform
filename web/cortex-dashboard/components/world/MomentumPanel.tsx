'use client';

import { BarChart } from '@arc/shared/components/Chart';
import type { ArtistEntry } from './useWorldData';

interface MomentumPanelProps {
  artists: ArtistEntry[];
  onSelect: (entityId: string) => void;
}

export function MomentumPanel({ artists, onSelect }: MomentumPanelProps) {
  const data = artists.map((a) => ({
    label: a.name || a.entity_id.slice(0, 12),
    value: Math.round((a.score ?? 0) * 100),
  }));

  return (
    <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 p-4 h-full flex flex-col">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Top Artists</h3>
      {data.length > 0 ? (
        <div className="flex-1 min-h-0">
          <BarChart
            data={data}
            horizontal
            color="var(--arc-gold-1)"
            height={Math.max(180, data.length * 28)}
          />
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center">
          <p className="text-xs text-arc-text-3">No artist data</p>
        </div>
      )}
    </div>
  );
}
