'use client';

import type { LeaderboardEntry } from '../../lib/reputationTypes';

interface Props {
  entries: LeaderboardEntry[];
  isLoading: boolean;
}

export function ReputationLeaderboard({ entries, isLoading }: Props) {
  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 animate-pulse">
            <div className="w-8 h-8 bg-arc-bg-3 rounded-full" />
            <div className="flex-1 space-y-1">
              <div className="h-4 w-1/3 bg-arc-bg-3 rounded" />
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
        <p className="text-sm text-arc-text-3">No reputation data yet.</p>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {entries.map((entry) => (
        <div
          key={entry.person_id}
          className="flex items-center gap-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 hover:border-arc-gold-border transition-colors"
        >
          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
            entry.rank === 1
              ? 'bg-arc-gold-dim text-arc-gold-1'
              : entry.rank === 2
                ? 'bg-slate-200/10 text-slate-300'
                : entry.rank === 3
                  ? 'bg-amber-700/10 text-amber-600'
                  : 'bg-arc-bg-3 text-arc-text-3'
          }`}>
            {entry.rank}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-arc-text-1 truncate">{entry.full_name ?? 'Anonymous'}</p>
          </div>
          <span className="text-sm font-semibold text-arc-gold-1">{Math.round(entry.score)}</span>
        </div>
      ))}
    </div>
  );
}
