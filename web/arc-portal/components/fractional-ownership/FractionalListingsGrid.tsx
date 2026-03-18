/**
 * Fractional Listings Grid Component
 *
 * Displays all fractional ownership listings in a grid layout.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface FractionalListing {
  listing_id: string;
  master_id: string;
  master_title: string;
  artist_name: string;
  total_shares: number;
  sold_shares: number;
  price_per_share_usd: number;
  funding_goal_usd: number;
  funding_raised_usd: number;
  funding_progress_pct: number;
  status: string;
  shareholder_count: number;
  launch_date: string;
}

interface FractionalListingsGridProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function FractionalListingsGrid({ autoRefresh = false, refreshInterval = 30000 }: FractionalListingsGridProps) {
  const [listings, setListings] = useState<FractionalListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'active' | 'fully_funded'>('active');

  const fetchListings = async () => {
    try {
      const statusParam = filter === 'all' ? `?limit=20` : `?status=${filter}&limit=20`;
      const response = await request<{ ok: boolean; data: { listings: FractionalListing[] } }>(
        `/ops/fractional-ownership/listings${statusParam}`
      );
      if (response.ok && response.data) {
        setListings(response.data.listings || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch listings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchListings();

    if (autoRefresh) {
      const interval = setInterval(fetchListings, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval, filter]);

  const getStatusBadge = (status: string) => {
    const badges: Record<string, { color: string; label: string }> = {
      active: { color: 'bg-arc-info-dim text-arc-info', label: 'Active' },
      fully_funded: { color: 'bg-arc-success-dim text-arc-success', label: 'Fully Funded' },
      draft: { color: 'bg-arc-bg-2 text-arc-text-1', label: 'Draft' },
      closed: { color: 'bg-arc-danger-dim text-arc-danger', label: 'Closed' },
    };
    const badge = badges[status] || badges.draft;
    return (
      <span className={`px-2 py-1 ${badge.color} text-xs font-semibold rounded`}>
        {badge.label}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          <div className="grid grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="h-64 bg-arc-bg-2 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading listings</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Fractional Listings</h2>
          <p className="text-sm text-arc-text-2 mt-1">Browse artworks available for fractional ownership</p>
        </div>

        {/* Filter Buttons */}
        <div className="flex gap-2">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-1 text-sm font-semibold rounded ${
              filter === 'all'
                ? 'bg-arc-info text-white'
                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('active')}
            className={`px-3 py-1 text-sm font-semibold rounded ${
              filter === 'active'
                ? 'bg-arc-info text-white'
                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
            }`}
          >
            Active
          </button>
          <button
            onClick={() => setFilter('fully_funded')}
            className={`px-3 py-1 text-sm font-semibold rounded ${
              filter === 'fully_funded'
                ? 'bg-arc-info text-white'
                : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
            }`}
          >
            Funded
          </button>
        </div>
      </div>

      <div className="p-6">
        {listings.length === 0 ? (
          <div className="p-12 text-center">
            <div className="text-6xl mb-4">🎨</div>
            <p className="text-arc-text-2 text-lg">No listings found</p>
            <p className="text-arc-text-3 text-sm mt-2">
              {filter === 'all' ? 'Create your first fractional listing' : `No ${filter} listings`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {listings.map((listing) => (
              <div
                key={listing.listing_id}
                className="border border-arc-border-1 rounded-[var(--arc-radius-button)] overflow-hidden hover:shadow-[var(--arc-shadow-card-hover)] transition-shadow"
              >
                {/* Artwork Preview Placeholder */}
                <div className="bg-gradient-to-br from-arc-gold-dim to-arc-danger-dim h-48 flex items-center justify-center">
                  <span className="text-4xl">🖼️</span>
                </div>

                <div className="p-4">
                  {/* Title & Status */}
                  <div className="flex items-start justify-between mb-2">
                    <h3 className="text-lg font-semibold text-arc-text-1 flex-1">{listing.master_title}</h3>
                    {getStatusBadge(listing.status)}
                  </div>

                  <p className="text-sm text-arc-text-2 mb-4">by {listing.artist_name}</p>

                  {/* Funding Progress Bar */}
                  <div className="mb-4">
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-arc-text-2 font-medium">
                        ${listing.funding_raised_usd.toLocaleString()} raised
                      </span>
                      <span className="text-arc-text-2">{listing.funding_progress_pct.toFixed(1)}%</span>
                    </div>
                    <div className="w-full bg-arc-bg-3 rounded-full h-2">
                      <div
                        className="bg-gradient-to-r from-arc-info-dim0 to-arc-gold-1 h-2 rounded-full transition-all"
                        style={{ width: `${Math.min(listing.funding_progress_pct, 100)}%` }}
                      ></div>
                    </div>
                    <div className="text-xs text-arc-text-3 mt-1">
                      Goal: ${listing.funding_goal_usd.toLocaleString()}
                    </div>
                  </div>

                  {/* Stats Grid */}
                  <div className="grid grid-cols-2 gap-3 text-sm mb-4">
                    <div className="bg-arc-bg-1 rounded p-2">
                      <div className="text-arc-text-3 text-xs">Share Price</div>
                      <div className="text-arc-text-1 font-semibold">${listing.price_per_share_usd}</div>
                    </div>
                    <div className="bg-arc-bg-1 rounded p-2">
                      <div className="text-arc-text-3 text-xs">Shareholders</div>
                      <div className="text-arc-text-1 font-semibold">{listing.shareholder_count}</div>
                    </div>
                    <div className="bg-arc-bg-1 rounded p-2">
                      <div className="text-arc-text-3 text-xs">Shares Sold</div>
                      <div className="text-arc-text-1 font-semibold">
                        {listing.sold_shares.toLocaleString()} / {listing.total_shares.toLocaleString()}
                      </div>
                    </div>
                    <div className="bg-arc-bg-1 rounded p-2">
                      <div className="text-arc-text-3 text-xs">Remaining</div>
                      <div className="text-arc-text-1 font-semibold">
                        {(listing.total_shares - listing.sold_shares).toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* Action Button */}
                  <button className="w-full px-4 py-2 bg-arc-info hover:bg-arc-info text-white rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors">
                    View Details →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
