'use client';

import { useEffect, useState, useMemo } from 'react';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { Tabs } from '@arc/shared/components/Tabs';
import type { TabItem } from '@arc/shared/components/Tabs';
import { SkeletonCard } from '@arc/shared/components/Skeleton';
import { Pagination } from '@arc/shared/components/Pagination';

interface DisplayPartner {
  partner_id: string;
  name: string;
  partner_type?: string;
  location: string;
  status: string;
  artworks_processed?: number;
  capabilities?: string[];
}

/* ── Static fallback (used when API is unavailable) ── */
const FALLBACK_PARTNERS = [
  { partner_id: 'pretinary', name: 'Pretinary Labs', partner_type: 'Print Lab', location: 'Portland, OR', status: 'active', artworks_processed: 1240 },
  { partner_id: 'artform', name: 'Artform Imaging', partner_type: 'Print Lab', location: 'London, UK', status: 'active', artworks_processed: 890 },
  { partner_id: 'elite', name: 'Elite Art Prints', partner_type: 'Print Lab', location: 'Berlin, DE', status: 'delay', artworks_processed: 430 },
  { partner_id: 'gallery-district', name: 'Chelsea Gallery District', partner_type: 'Gallery', location: 'New York, NY', status: 'active', artworks_processed: 280 },
  { partner_id: 'tate-collab', name: 'Tate Collaboration', partner_type: 'Gallery', location: 'London, UK', status: 'active', artworks_processed: 150 },
  { partner_id: 'art-logistics', name: 'ARC Logistics', partner_type: 'Fulfillment', location: 'Miami, FL', status: 'active', artworks_processed: 2100 },
  { partner_id: 'frame-master', name: 'Frame Master Pro', partner_type: 'Framing', location: 'Los Angeles, CA', status: 'active', artworks_processed: 670 },
  { partner_id: 'scan-tech', name: 'ScanTech Studios', partner_type: 'Capture', location: 'San Francisco, CA', status: 'onboarding', artworks_processed: 0 },
];

const TYPE_FILTERS: TabItem[] = [
  { id: 'All', label: 'All' },
  { id: 'Print Lab', label: 'Print Lab' },
  { id: 'Gallery', label: 'Gallery' },
  { id: 'Fulfillment', label: 'Fulfillment' },
  { id: 'Framing', label: 'Framing' },
  { id: 'Capture', label: 'Capture' },
];

function PartnerStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    delay: 'text-arc-warning bg-arc-warning-dim border-arc-warning/25',
    onboarding: 'text-arc-info bg-arc-info-dim border-arc-info/25',
    inactive: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.inactive}`}>
      {status || 'Unknown'}
    </span>
  );
}

const PAGE_SIZE = 12;

export default function PartnersPage() {
  const [typeFilter, setTypeFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const handleFilterChange = (tabId: string) => {
    setTypeFilter(tabId);
    setPage(1);
  };

  const { data: apiPartners, isLoading, error } = useApi(() => api.partners.list());

  // Use API data if available, fall back to static data
  const partners: DisplayPartner[] = useMemo(() => {
    if (apiPartners && apiPartners.length > 0) return apiPartners;
    if (error) return FALLBACK_PARTNERS;
    return isLoading ? [] : FALLBACK_PARTNERS;
  }, [apiPartners, isLoading, error]);

  const filtered = useMemo(() => {
    let items = partners;
    if (typeFilter !== 'All') {
      items = items.filter((p) => (p.partner_type || '') === typeFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      items = items.filter((p) =>
        p.name.toLowerCase().includes(q) ||
        (p.location || '').toLowerCase().includes(q)
      );
    }
    return items;
  }, [partners, typeFilter, search]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page],
  );

  useEffect(() => {
    setPage(1);
  }, [search]);

  const kpis = useMemo(() => [
    { label: 'Total Partners', value: partners.length, color: 'text-arc-text-1' },
    { label: 'Active', value: partners.filter((p) => p.status === 'active').length, color: 'text-arc-success' },
    { label: 'Print Labs', value: partners.filter((p) => (p.partner_type || '') === 'Print Lab').length, color: 'text-arc-gold-1' },
    { label: 'Artworks Processed', value: partners.reduce((s, p) => s + (p.artworks_processed || 0), 0).toLocaleString(), color: 'text-arc-info' },
  ], [partners]);

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">Partners</h1>
          <p className="mt-1 text-sm text-arc-text-3">Print labs, galleries, and fulfillment partners in the ARC network</p>
        </div>
        <span className="text-sm text-arc-text-3 font-mono tabular-nums">{partners.length} partners</span>
      </header>

      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {kpis.map((stat) => (
          <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
            <p className={`text-xl font-display font-bold tabular-nums ${stat.color}`}>
              {isLoading ? '—' : stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Search + Type Tabs */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1 max-w-xs">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search partners…"
            className="w-full pl-9 pr-4 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
          />
        </div>
        <Tabs
          tabs={TYPE_FILTERS}
          value={typeFilter}
          onChange={handleFilterChange}
          variant="pills"
          size="sm"
        />
      </div>

      {/* Loading state */}
      {isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <SkeletonCard key={n} showImage={false} />
          ))}
        </div>
      )}

      {/* Partners Grid */}
      {!isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {paginated.map((partner) => (
            <div
              key={partner.partner_id}
              className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-arc-text-1">{partner.name}</h3>
                <PartnerStatusBadge status={partner.status} />
              </div>
              <div className="space-y-2 mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-[0.6875rem] text-arc-gold-1 bg-arc-gold-dim px-2 py-0.5 rounded-[var(--arc-radius-small)] font-medium uppercase tracking-wider">
                    {partner.partner_type || 'Partner'}
                  </span>
                </div>
                <p className="text-[0.8125rem] text-arc-text-2 flex items-center gap-1.5">
                  <svg className="w-3.5 h-3.5 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                  </svg>
                  {partner.location || '—'}
                </p>
              </div>
              <div className="pt-3 border-t border-arc-border-1 flex items-center justify-between">
                <span className="text-xs text-arc-text-3">{(partner.artworks_processed || 0).toLocaleString()} artworks processed</span>
                <button className="text-xs text-arc-gold-1 hover:underline">Details &rsaquo;</button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {!isLoading && totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          className="mt-2"
        />
      )}

      {/* Empty state */}
      {!isLoading && filtered.length === 0 && (
        <div className="text-center py-16">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
            <svg className="w-7 h-7 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold text-arc-text-1 mb-1">No partners found</h3>
          <p className="text-xs text-arc-text-3">
            {search ? `No results for "${search}". Try a different search term.` : 'No partners match this filter.'}
          </p>
        </div>
      )}
    </div>
  );
}
