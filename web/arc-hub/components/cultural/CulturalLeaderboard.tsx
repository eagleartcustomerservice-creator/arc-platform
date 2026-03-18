'use client';

import type { CulturalLeaderboardEntry } from '../../lib/culturalSignalTypes';

interface Props {
  entries: CulturalLeaderboardEntry[];
  isLoading: boolean;
}

export function CulturalLeaderboard({ entries, isLoading }: Props) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 animate-pulse">
            <div className="w-8 h-8 bg-arc-bg-3 rounded-full" />
            <div className="flex-1 space-y-1">
              <div className="h-4 w-1/3 bg-arc-bg-3 rounded" />
              <div className="h-3 w-1/4 bg-arc-bg-2 rounded" />
            </div>
            <div className="h-5 w-12 bg-arc-bg-3 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-arc-text-3">No cultural scores computed yet.</p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {entries.map((entry, i) => (
        <a
          key={entry.master_id}
          href={`/asset/${entry.master_id}`}
          className="flex items-center gap-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 hover:border-arc-gold-border transition-colors"
        >
          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
            i === 0
              ? 'bg-arc-gold-dim text-arc-gold-1'
              : i === 1
                ? 'bg-slate-200/10 text-slate-300'
                : i === 2
                  ? 'bg-amber-700/10 text-amber-600'
                  : 'bg-arc-bg-3 text-arc-text-3'
          }`}>
            {i + 1}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-arc-text-1 truncate">{entry.title}</p>
            <p className="text-[0.625rem] text-arc-text-3 truncate">{entry.artist_name ?? 'Unknown'}</p>
          </div>
          <span className="text-sm font-semibold text-arc-gold-1">{Math.round(entry.overall_cultural_score)}</span>
        </a>
      ))}
    </div>
  );
}
