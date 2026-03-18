'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import type { ForumThread } from '../../../lib/types';
import { PostCard } from '../../../components/PostCard';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface Profile {
  person_id: string;
  full_name: string | null;
  identity_type: string;
  reputation?: {
    overall_score: number;
    provenance_score: number;
    market_score: number;
    critical_score: number;
    cultural_score: number;
    technical_score: number;
  };
}

export default function ProfilePage() {
  const { id } = useParams<{ id: string }>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [threads, setThreads] = useState<ForumThread[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('arc_access_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    Promise.all([
      fetch(`${API_BASE}/v1/hub/reputation/${id}`, { headers })
        .then((r) => r.json())
        .then((j) => {
          if (j.ok) {
            setProfile({
              person_id: id,
              full_name: j.data.full_name ?? null,
              identity_type: j.data.identity_type ?? 'member',
              reputation: j.data,
            });
          } else {
            setProfile({ person_id: id, full_name: null, identity_type: 'member' });
          }
        })
        .catch(() => { setProfile({ person_id: id, full_name: null, identity_type: 'member' }); }),

      fetch(`${API_BASE}/v1/hub/forum/threads?author=${id}&limit=20`, { headers })
        .then((r) => r.json())
        .then((j) => { if (j.ok) setThreads(j.data?.threads ?? j.data ?? []); })
        .catch(() => {}),
    ]).finally(() => setIsLoading(false));
  }, [id]);

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-6 animate-pulse">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-arc-bg-3" />
            <div className="space-y-2">
              <div className="h-5 w-40 bg-arc-bg-3 rounded" />
              <div className="h-3 w-24 bg-arc-bg-3 rounded" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 mt-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-16 bg-arc-bg-3 rounded-lg" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const name = profile?.full_name ?? profile?.person_id ?? id;
  const rep = profile?.reputation;

  const scoreDims = rep ? [
    { label: 'Overall', value: rep.overall_score },
    { label: 'Provenance', value: rep.provenance_score },
    { label: 'Market', value: rep.market_score },
    { label: 'Critical', value: rep.critical_score },
    { label: 'Cultural', value: rep.cultural_score },
    { label: 'Technical', value: rep.technical_score },
  ] : [];

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Profile header */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full bg-arc-bg-3 flex items-center justify-center text-2xl font-bold text-arc-text-2 shrink-0">
            {name.charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className="text-lg font-bold text-arc-text-1">{name}</h1>
            <p className="text-sm text-arc-text-3 capitalize">{profile?.identity_type ?? 'Member'}</p>
          </div>
        </div>

        {/* Reputation scores */}
        {scoreDims.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 mt-5">
            {scoreDims.map((s) => (
              <div key={s.label} className="rounded-lg bg-arc-bg-2 px-3 py-2.5 text-center">
                <p className="text-lg font-bold text-arc-gold-1">{Math.round(s.value)}</p>
                <p className="text-[0.5625rem] text-arc-text-3 uppercase tracking-wider">{s.label}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Posts by this member */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Posts by {name}</h2>
        {threads.length === 0 ? (
          <p className="text-sm text-arc-text-3 py-8 text-center">No posts yet.</p>
        ) : (
          <div className="space-y-2">
            {threads.map((t) => (
              <PostCard key={t.thread_id} thread={t} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
