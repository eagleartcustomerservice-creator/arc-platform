'use client';

import { useState, useMemo } from 'react';
import { useMarketData } from '../../hooks/useMarketData';
import { ArtworkCard } from '../../components/ArtworkCard';
import { SectionHeader } from '../../components/SectionHeader';
import { SkeletonCard } from '@arc/shared/components/Skeleton';

type StatusFilter = 'all' | 'active' | 'funding' | 'fully_funded';
type SortBy = 'newest' | 'price_asc' | 'price_desc' | 'popular';

const statusOptions: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'funding', label: 'Funding' },
  { value: 'fully_funded', label: 'Fully Funded' },
];

export default function DiscoverPage() {
  const { listings, loading } = useMarketData();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    let result = [...listings];

    if (statusFilter !== 'all') {
      result = result.filter((l) => l.status === statusFilter);
    }
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (l) =>
          (l.title ?? '').toLowerCase().includes(q) ||
          (l.artist_name ?? '').toLowerCase().includes(q),
      );
    }

    switch (sortBy) {
      case 'price_asc':
        result.sort((a, b) => (a.share_price ?? 0) - (b.share_price ?? 0));
        break;
      case 'price_desc':
        result.sort((a, b) => (b.share_price ?? 0) - (a.share_price ?? 0));
        break;
      case 'popular':
        result.sort((a, b) => (b.shareholder_count ?? 0) - (a.shareholder_count ?? 0));
        break;
    }

    return result;
  }, [listings, statusFilter, sortBy, search]);

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      <SectionHeader
        title="Discover Artworks"
        subtitle="Browse optically certified, museum-grade artworks available for fractional investment on the ARC Exchange."
      />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search artworks or artists..."
          className="px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-[var(--exchange-accent)] focus:outline-none w-64"
        />

        {/* Status filter chips */}
        <div className="flex gap-1.5">
          {statusOptions.map((opt) => (
            <button
              key={opt.value}
              onClick={() => setStatusFilter(opt.value)}
              className={`px-3 py-1.5 text-xs rounded-full border transition-colors ${
                statusFilter === opt.value
                  ? 'bg-[var(--exchange-accent-dim)] border-[var(--exchange-accent-border)] text-[var(--exchange-accent)]'
                  : 'border-arc-border-1 text-arc-text-3 hover:text-arc-text-2 hover:border-arc-border-2'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortBy)}
          className="px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-[var(--exchange-accent)] focus:outline-none"
        >
          <option value="newest">Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="popular">Most Popular</option>
        </select>

        <span className="text-xs text-arc-text-3 ml-auto tabular-nums">{filtered.length} result{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((l) => (
            <ArtworkCard
              key={l.listing_id}
              listingId={l.listing_id}
              title={l.title ?? 'Untitled'}
              artistName={l.artist_name}
              sharePrice={l.share_price ?? l.price_per_share ?? 0}
              soldShares={l.sold_shares ?? 0}
              totalShares={l.total_shares ?? 100}
              fundingRaisedUsd={l.funding_raised_usd}
              fundingGoalUsd={l.funding_goal_usd}
              shareholderCount={l.shareholder_count}
              status={l.status ?? 'active'}
              change24h={l.change_24h}
            />
          ))}
        </div>
      )}
      {!loading && filtered.length === 0 && (
        <div className="text-center py-16">
          <p className="text-sm text-arc-text-2 mb-1">No artworks match your filters.</p>
          <p className="text-xs text-arc-text-3">Try adjusting your search or filter criteria, or browse all listings.</p>
        </div>
      )}
    </div>
  );
}
