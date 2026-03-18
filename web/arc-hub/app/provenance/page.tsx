'use client';

import { useState } from 'react';
import { useProvenanceStats } from '../../hooks/useProvenance';
import type { ProvenanceBookmark } from '../../lib/provenanceTypes';

export default function ProvenancePage() {
  const { stats, bookmarks, isLoading, error } = useProvenanceStats();
  const [search, setSearch] = useState('');

  const filtered = search
    ? bookmarks.filter((b: ProvenanceBookmark) =>
        b.asset_title?.toLowerCase().includes(search.toLowerCase()) ||
        b.creator_name?.toLowerCase().includes(search.toLowerCase())
      )
    : bookmarks;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Provenance Engine</h1>
        <p className="text-sm text-arc-text-3 mt-1">Track lineage, chain of custody, and authenticity across all assets.</p>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      {/* Stats cards */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: 'Provenance Edges', value: stats.total_edges },
            { label: 'Total Disputes', value: stats.total_disputes },
            { label: 'Open Disputes', value: stats.open_disputes },
            { label: 'Active Certificates', value: stats.active_certificates },
            { label: 'Reports Generated', value: stats.total_reports },
          ].map((item) => (
            <div key={item.label} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 text-center">
              <p className="text-lg font-bold text-arc-text-1">{item.value}</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wide mt-0.5">{item.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Bookmarked assets */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-arc-text-1">Bookmarked Assets</h2>
          <input
            type="text"
            placeholder="Search bookmarks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none w-48"
          />
        </div>

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
                <div className="h-4 w-1/3 bg-arc-bg-3 rounded" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-arc-text-3">No bookmarked assets. Browse asset pages to bookmark provenance chains.</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {filtered.map((b: ProvenanceBookmark) => (
              <a
                key={b.bookmark_id}
                href={`/asset/${b.master_id}`}
                className="flex items-center gap-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 hover:border-arc-gold-border transition-colors"
              >
                <div className="w-8 h-8 rounded-full bg-arc-gold-dim flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M17.593 3.322c1.1.128 1.907 1.077 1.907 2.185V21L12 17.25 4.5 21V5.507c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0111.186 0z" />
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-arc-text-1 truncate">{b.asset_title}</p>
                  <p className="text-[0.625rem] text-arc-text-3">{b.creator_name ?? 'Unknown'}{b.label ? ` \u00b7 ${b.label}` : ''}</p>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
