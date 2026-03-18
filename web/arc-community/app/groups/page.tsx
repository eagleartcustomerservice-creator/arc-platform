'use client';

import { useState, useEffect } from 'react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface Workspace {
  workspace_id: string;
  title: string;
  description: string | null;
  workspace_type: string;
  member_count: number;
  created_at: string;
}

export default function GroupsPage() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('arc_access_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    fetch(`${API_BASE}/v1/hub/workspaces`, { headers })
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) setWorkspaces(j.data?.workspaces ?? j.data ?? []);
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  const typeColors: Record<string, string> = {
    exhibition: 'bg-purple-500/10 text-purple-400',
    licensing: 'bg-sky-500/10 text-sky-400',
    collection: 'bg-emerald-500/10 text-emerald-400',
    custom: 'bg-arc-gold-dim text-arc-gold-1',
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-arc-text-1">Groups</h1>
        <button className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">
          Create Group
        </button>
      </div>

      <p className="text-sm text-arc-text-3">
        Join groups to connect with like-minded collectors, artists, and enthusiasts. Share knowledge and collaborate on projects.
      </p>

      {isLoading ? (
        <div className="grid gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5 animate-pulse">
              <div className="h-5 bg-arc-bg-3 rounded w-1/3 mb-2" />
              <div className="h-3 bg-arc-bg-3 rounded w-3/4 mb-3" />
              <div className="flex gap-3">
                <div className="h-5 w-16 bg-arc-bg-3 rounded-full" />
                <div className="h-5 w-20 bg-arc-bg-3 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : workspaces.length === 0 ? (
        <div className="text-center py-16">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-arc-bg-2 flex items-center justify-center">
            <svg className="w-8 h-8 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold text-arc-text-1 mb-1">No groups yet</h3>
          <p className="text-xs text-arc-text-3 mb-4">Be the first to create a community group.</p>
          <button className="px-4 py-2 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">
            Create Group
          </button>
        </div>
      ) : (
        <div className="grid gap-3">
          {workspaces.map((ws) => (
            <a
              key={ws.workspace_id}
              href={`/groups/${ws.workspace_id}`}
              className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5 hover:border-arc-border-2 transition-all group"
            >
              <div className="flex items-start justify-between mb-2">
                <h3 className="text-[0.9375rem] font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors">
                  {ws.title}
                </h3>
                <span className={`px-2 py-0.5 rounded-full text-[0.625rem] font-medium ${typeColors[ws.workspace_type] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
                  {ws.workspace_type}
                </span>
              </div>
              {ws.description && (
                <p className="text-sm text-arc-text-3 line-clamp-2 mb-3">{ws.description}</p>
              )}
              <div className="flex items-center gap-4 text-xs text-arc-text-3">
                <span className="flex items-center gap-1">
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                  </svg>
                  {ws.member_count} members
                </span>
                <button
                  onClick={(e) => { e.preventDefault(); }}
                  className="px-3 py-0.5 rounded-full bg-arc-gold-1 text-arc-bg-1 text-[0.6875rem] font-medium hover:bg-arc-gold-2 transition-colors"
                >
                  Join
                </button>
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
