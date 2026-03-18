'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Production status mapping ── */
const STATUS_TABS = ['All', 'Scheduled', 'Scanning', 'Editing', 'Proofing', 'Complete'] as const;

function StatusBadge({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    scheduled: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
    scanning: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    editing: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    proofing: 'bg-arc-gold-3/10 text-arc-gold-2 border-arc-gold-border/20',
    complete: 'bg-arc-success-dim text-arc-success border-arc-success/25',
    approved: 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border',
    rejected: 'bg-arc-danger-dim text-arc-danger border-arc-danger/25',
  };

  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${colorMap[status?.toLowerCase()] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1'}`}>
      {status || 'Unknown'}
    </span>
  );
}

export default function ProductionPage() {
  const { actor } = useSessionAuth();
  const artistId = actor?.actor_person_id || '';
  const [statusFilter, setStatusFilter] = useState('All');

  /* Fetch artist's masters (artworks in production pipeline) */
  const { data, isLoading, error } = useApi(
    () => (artistId ? api.masters.list() : Promise.resolve(null)),
    [artistId],
  );

  const masters = data ?? [];

  const filtered = statusFilter === 'All'
    ? masters
    : masters.filter((m) =>
        (m.state || '').toLowerCase() === statusFilter.toLowerCase()
      );

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      {/* ── Page Header ───────────────────────────────── */}
      <header>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
          Production Tracker
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Track the progress of your artworks through scanning, editing, proofing, and certification
        </p>
      </header>

      {/* ── Pipeline Overview ─────────────────────────── */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total', count: masters.length, color: 'text-arc-text-1' },
          { label: 'Scanning', count: masters.filter((m) => (m.state || '').toLowerCase() === 'scanning').length, color: 'text-arc-info' },
          { label: 'Editing', count: masters.filter((m) => (m.state || '').toLowerCase() === 'editing').length, color: 'text-arc-warning' },
          { label: 'Proofing', count: masters.filter((m) => (m.state || '').toLowerCase() === 'proofing').length, color: 'text-arc-gold-2' },
          { label: 'Complete', count: masters.filter((m) => (m.state || '').toLowerCase() === 'complete').length, color: 'text-arc-success' },
        ].map((stat) => (
          <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
            <p className={`text-xl font-display font-bold tabular-nums ${stat.color}`}>{stat.count}</p>
          </div>
        ))}
      </div>

      {/* ── Filter Tabs ───────────────────────────────── */}
      <div className="flex gap-1 overflow-x-auto pb-1">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setStatusFilter(tab)}
            className={`px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] whitespace-nowrap ${
              statusFilter === tab
                ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 border border-transparent'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* ── Loading ───────────────────────────────────── */}
      {isLoading && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* ── Error ─────────────────────────────────────── */}
      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {/* ── Production Table ──────────────────────────── */}
      {!isLoading && !error && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          {/* Table header */}
          <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-arc-border-1 bg-arc-bg-1">
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Artwork</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Status</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Medium</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Updated</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Action</span>
          </div>

          {/* Rows */}
          {filtered.length > 0 ? (
            <div className="divide-y divide-arc-border-1">
              {filtered.map((master) => (
                <div
                  key={master.master_id}
                  className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 sm:gap-4 px-5 py-4 hover:bg-arc-bg-3/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-[var(--arc-radius-small)] bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center shrink-0">
                      <svg className="w-5 h-5 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <span className="text-sm font-medium text-arc-text-1 truncate">
                      {master.title || 'Untitled'}
                    </span>
                  </div>
                  <div className="flex items-center">
                    <StatusBadge status={master.state || 'scheduled'} />
                  </div>
                  <div className="flex items-center">
                    <span className="text-sm text-arc-text-2">{master.asset_kind || '—'}</span>
                  </div>
                  <div className="flex items-center">
                    <span className="text-xs text-arc-text-3">
                      {master.updated_at ? new Date(master.updated_at).toLocaleDateString() : '—'}
                    </span>
                  </div>
                  <div className="flex items-center">
                    <button className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors duration-[var(--arc-transition-fast)]">
                      View &rsaquo;
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-16 text-center">
              <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center">
                <svg className="w-6 h-6 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
              <p className="text-sm text-arc-text-2">
                {statusFilter !== 'All' ? `No artworks in ${statusFilter.toLowerCase()} status.` : 'No artworks in the production pipeline.'}
              </p>
              <Link
                href="/works/new"
                className="inline-flex items-center gap-1.5 mt-4 text-sm text-arc-gold-1 hover:underline"
              >
                Upload New Artwork →
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
