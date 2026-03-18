'use client';

import { useState, useEffect } from 'react';
import { OnlineMembers } from './OnlineMembers';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface TrendingThread {
  thread_id: string;
  title: string;
  reply_count: number;
  vote_count: number;
  category: string;
}

export function TrendingSidebar() {
  const [trending, setTrending] = useState<TrendingThread[]>([]);
  const [topMembers, setTopMembers] = useState<any[]>([]);

  useEffect(() => {
    const token = localStorage.getItem('arc_access_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    // Fetch hot threads (sorted by recent activity)
    fetch(`${API_BASE}/v1/hub/forum/threads?limit=5`, { headers })
      .then((r) => r.json())
      .then((j) => { if (j.ok) setTrending(j.data.threads ?? j.data ?? []); })
      .catch(() => {});

    // Fetch top reputation
    fetch(`${API_BASE}/v1/hub/reputation/leaderboard?dimension=overall&limit=5`, { headers })
      .then((r) => r.json())
      .then((j) => { if (j.ok) setTopMembers(j.data ?? []); })
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-5">
      {/* Trending discussions */}
      <div>
        <h3 className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-arc-text-3 mb-2">Trending</h3>
        {trending.length === 0 ? (
          <p className="text-xs text-arc-text-3 px-1">No trending discussions yet.</p>
        ) : (
          <div className="space-y-1">
            {trending.map((t, idx) => (
              <a
                key={t.thread_id}
                href={`/thread/${t.thread_id}`}
                className="block px-2 py-2 rounded-lg hover:bg-arc-bg-2 transition-colors group"
              >
                <p className="text-[0.8125rem] text-arc-text-1 group-hover:text-arc-gold-1 transition-colors line-clamp-2 leading-snug">
                  {t.title}
                </p>
                <div className="flex items-center gap-3 mt-1 text-[0.625rem] text-arc-text-3">
                  <span>{t.vote_count} votes</span>
                  <span>{t.reply_count} replies</span>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-arc-border-1" />

      {/* Top members */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-arc-text-3">Top Members</h3>
          <a href="/leaderboard" className="text-[0.625rem] text-arc-gold-1 hover:underline">View all</a>
        </div>
        {topMembers.length === 0 ? (
          <p className="text-xs text-arc-text-3 px-1">No reputation data yet.</p>
        ) : (
          <div className="space-y-1">
            {topMembers.map((m: any, idx: number) => (
              <a
                key={m.person_id}
                href={`/profile/${m.person_id}`}
                className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-arc-bg-2 transition-colors"
              >
                <span className="w-5 h-5 rounded-full bg-arc-gold-dim flex items-center justify-center text-[0.5625rem] font-bold text-arc-gold-1 shrink-0">
                  {idx + 1}
                </span>
                <span className="text-sm text-arc-text-2 truncate">{m.full_name ?? m.person_id}</span>
                <span className="ml-auto text-[0.625rem] font-semibold text-arc-text-3">{Math.round(m.overall_score)}</span>
              </a>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-arc-border-1" />

      {/* Online presence */}
      <OnlineMembers />

      <div className="border-t border-arc-border-1" />

      {/* Community info */}
      <div className="px-2">
        <p className="text-[0.6875rem] text-arc-text-3 leading-relaxed">
          ARC Community is the social layer of the ARC cultural infrastructure. Discuss art, discover artists, join groups, and build your reputation.
        </p>
        <div className="flex gap-3 mt-3">
          <a href="https://efa-arc.com" target="_blank" rel="noopener noreferrer" className="text-[0.625rem] text-arc-gold-1 hover:underline">efa-arc.com</a>
        </div>
      </div>
    </div>
  );
}
