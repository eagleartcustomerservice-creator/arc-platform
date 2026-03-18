'use client';

import { useState, useEffect } from 'react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface LeaderboardEntry {
  person_id: string;
  full_name: string | null;
  overall_score: number;
  rank: number;
}

type Dimension = 'overall' | 'provenance' | 'market' | 'critical' | 'cultural' | 'technical';

const DIMENSIONS: { value: Dimension; label: string }[] = [
  { value: 'overall', label: 'Overall' },
  { value: 'provenance', label: 'Provenance' },
  { value: 'market', label: 'Market' },
  { value: 'critical', label: 'Critical' },
  { value: 'cultural', label: 'Cultural' },
  { value: 'technical', label: 'Technical' },
];

export default function LeaderboardPage() {
  const [dimension, setDimension] = useState<Dimension>('overall');
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setIsLoading(true);
    const token = localStorage.getItem('arc_access_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    fetch(`${API_BASE}/v1/hub/reputation/leaderboard?dimension=${dimension}&limit=50`, { headers })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) setEntries(j.data ?? []);
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [dimension]);

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div>
        <h1 className="text-lg font-bold text-arc-text-1 mb-1">Reputation Leaderboard</h1>
        <p className="text-sm text-arc-text-3">Top community members ranked by reputation score.</p>
      </div>

      {/* Dimension tabs */}
      <div className="flex items-center gap-1 bg-arc-bg-1 rounded-lg border border-arc-border-1 p-1 overflow-x-auto">
        {DIMENSIONS.map((d) => (
          <button
            key={d.value}
            onClick={() => setDimension(d.value)}
            className={[
              'px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors',
              dimension === d.value
                ? 'bg-arc-bg-3 text-arc-text-1'
                : 'text-arc-text-3 hover:text-arc-text-2',
            ].join(' ')}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Leaderboard */}
      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="flex items-center gap-4 px-4 py-3 rounded-xl bg-arc-bg-1 border border-arc-border-1 animate-pulse">
              <div className="w-8 h-8 rounded-full bg-arc-bg-3" />
              <div className="flex-1">
                <div className="h-4 bg-arc-bg-3 rounded w-1/3" />
              </div>
              <div className="h-4 w-12 bg-arc-bg-3 rounded" />
            </div>
          ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-3">No reputation data available yet.</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {entries.map((entry, idx) => {
            const rank = idx + 1;
            const medal = rank === 1 ? 'text-yellow-400' : rank === 2 ? 'text-gray-300' : rank === 3 ? 'text-amber-600' : '';
            return (
              <a
                key={entry.person_id}
                href={`/profile/${entry.person_id}`}
                className="flex items-center gap-4 px-4 py-3 rounded-xl bg-arc-bg-1 border border-arc-border-1 hover:border-arc-border-2 transition-all group"
              >
                {/* Rank */}
                <span className={`w-8 text-center text-sm font-bold ${medal || 'text-arc-text-3'}`}>
                  {rank <= 3 ? (
                    <span className="text-lg">{rank === 1 ? '\u{1F947}' : rank === 2 ? '\u{1F948}' : '\u{1F949}'}</span>
                  ) : (
                    `#${rank}`
                  )}
                </span>

                {/* Avatar placeholder */}
                <div className="w-9 h-9 rounded-full bg-arc-bg-3 flex items-center justify-center text-sm font-bold text-arc-text-2 shrink-0">
                  {(entry.full_name ?? entry.person_id).charAt(0).toUpperCase()}
                </div>

                {/* Name */}
                <div className="flex-1 min-w-0">
                  <span className="text-sm font-medium text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate block">
                    {entry.full_name ?? entry.person_id}
                  </span>
                </div>

                {/* Score */}
                <div className="text-right">
                  <span className="text-sm font-bold text-arc-gold-1">{Math.round(entry.overall_score)}</span>
                  <span className="text-[0.625rem] text-arc-text-3 ml-1">pts</span>
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
