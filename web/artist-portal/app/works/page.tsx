'use client';

import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── State badge ──────────────────────────────────────────── */

const STATE_STYLES: Record<string, string> = {
  captured: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
  certified: 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border',
  active_circulation: 'bg-arc-success-dim text-arc-success border-arc-success/30',
  distributed: 'bg-arc-info-dim text-arc-info border-arc-info/30',
  archived: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2',
};

export default function WorksLibraryPage() {
  const { data: masters, isLoading, error } = useApi(() => api.masters.list(), []);
  const items = masters ?? [];

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
            My Works
          </h1>
          <p className="text-sm text-arc-text-3 mt-1">
            {items.length} master {items.length === 1 ? 'asset' : 'assets'}
          </p>
        </div>
        <Link
          href="/works/new"
          className="inline-flex items-center gap-2 px-4 py-2 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 shadow-gold-glow transition-all arc-glint"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Work
        </Link>
      </header>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center h-64">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {/* Works Grid */}
      {!isLoading && items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((master) => (
            <Link
              key={master.master_id}
              href={`/works/detail?id=${master.master_id}`}
              className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
            >
              {/* Image placeholder */}
              <div className="aspect-[3/2] bg-arc-bg-1 flex items-center justify-center relative">
                <div className="absolute inset-0 bg-gradient-to-t from-arc-black/30 to-transparent" />
                <svg className="w-10 h-10 text-arc-text-3 z-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                {/* Certified lock */}
                {master.is_certified && (
                  <div className="absolute top-3 right-3 w-7 h-7 rounded-full bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center z-10">
                    <svg className="w-3.5 h-3.5 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                )}
              </div>

              <div className="p-4">
                <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate">
                  {master.title}
                </h3>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-xs text-arc-text-3">{master.asset_kind}</span>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-[var(--arc-radius-pill)] text-[0.625rem] font-medium border ${
                      STATE_STYLES[master.state] || STATE_STYLES.captured
                    }`}
                  >
                    {master.state?.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && items.length === 0 && !error && (
        <div className="text-center py-20 bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1">
          <svg className="w-16 h-16 mx-auto text-arc-text-3 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">No works yet</h3>
          <p className="text-sm text-arc-text-2 mb-6">Create your first master asset to begin.</p>
          <Link
            href="/works/new"
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 shadow-gold-glow transition-all arc-glint"
          >
            Create Master Asset
          </Link>
        </div>
      )}
    </div>
  );
}
