'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { Tabs } from '@arc/shared/components/Tabs';
import type { TabItem } from '@arc/shared/components/Tabs';
import { SkeletonTable, SkeletonKpiRow } from '@arc/shared/components/Skeleton';
import { Pagination } from '@arc/shared/components/Pagination';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STATUS_TABS: TabItem[] = [
  { id: 'All', label: 'All' },
  { id: 'Active', label: 'Active' },
  { id: 'Draft', label: 'Draft' },
  { id: 'Archived', label: 'Archived' },
];

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'bg-arc-success-dim text-arc-success border-arc-success/25',
    draft: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
    archived: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    pending: 'bg-arc-info-dim text-arc-info border-arc-info/25',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.draft}`}>
      {status || 'Draft'}
    </span>
  );
}

const PAGE_SIZE = 20;

export default function MastersPage() {
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useApi(
    () => api.masters.list(),
    [],
  );

  const masters = data ?? [];
  const statusFiltered = statusFilter === 'All'
    ? masters
    : masters.filter((m) => (m.state || '').toLowerCase() === statusFilter.toLowerCase());
  const normalizedQuery = query.trim().toLowerCase();
  const filtered = normalizedQuery
    ? statusFiltered.filter((master) =>
      [
        master.title,
        master.artist_name,
        master.master_id,
        master.state,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    )
    : statusFiltered;

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page],
  );

  const handleFilterChange = (tabId: string) => {
    setStatusFilter(tabId);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">Masters</h1>
          <p className="mt-1 text-sm text-arc-text-3">All master artwork records across the platform</p>
        </div>
        <span className="text-sm text-arc-text-3 font-mono tabular-nums">{masters.length} records</span>
      </header>

      {/* Search + Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <form className="flex-1 flex" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(searchInput); }}>
          <input
            type="text"
            placeholder="Search masters..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="flex-1 px-4 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-l-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
          />
          <button type="submit" className="px-4 py-2.5 bg-arc-bg-3 border border-l-0 border-arc-border-1 rounded-r-[var(--arc-radius-button)] text-arc-text-2 hover:text-arc-text-1 transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </button>
        </form>

        <Tabs
          tabs={STATUS_TABS}
          value={statusFilter}
          onChange={handleFilterChange}
          variant="pills"
          size="sm"
        />
      </div>

      {/* Loading */}
      {isLoading && (
        <SkeletonTable rows={6} columns={5} />
      )}

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">{error}</div>
      )}

      {/* Table */}
      {!isLoading && !error && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-arc-border-1 bg-arc-bg-1">
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Title</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Artist</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Status</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Editions</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Created</span>
          </div>

          {paginated.length > 0 ? (
            <div className="divide-y divide-arc-border-1">
              {paginated.map((master) => (
                <Link key={master.master_id} href={`/masters/${master.master_id}`} className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 sm:gap-4 px-5 py-3 hover:bg-arc-bg-3/40 transition-colors cursor-pointer">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-[var(--arc-radius-small)] bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center shrink-0">
                      <svg className="w-4 h-4 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <span className="text-sm font-medium text-arc-text-1 truncate">{master.title || 'Untitled'}</span>
                  </div>
                  <span className="text-sm text-arc-text-2 truncate">{master.artist_name || '—'}</span>
                  <div><StatusBadge status={master.state} /></div>
                  <span className="text-sm text-arc-text-2 font-mono tabular-nums">{master.edition_count ?? master.token_count ?? 0}</span>
                  <span className="text-xs text-arc-text-3">{master.created_at ? new Date(master.created_at).toLocaleDateString() : '—'}</span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="px-5 py-16 text-center">
              <p className="text-sm text-arc-text-3">No master records found.</p>
            </div>
          )}
        </div>
      )}

      {/* Pagination */}
      {!isLoading && !error && totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          className="mt-4"
        />
      )}
    </div>
  );
}
