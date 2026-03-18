'use client';

import { useEffect, useState, useCallback } from 'react';
import { api } from '@arc/shared/lib/api-client';

interface MarketStats {
  total_market_cap_usd: number;
  volume_24h_usd: number;
  active_listings: number;
  total_trades_24h: number;
  [key: string]: unknown;
}

interface Listing {
  listing_id: string;
  title?: string;
  artist_name?: string;
  share_price?: number;
  price_per_share?: number;
  total_shares?: number;
  sold_shares?: number;
  funding_raised_usd?: number;
  funding_goal_usd?: number;
  shareholder_count?: number;
  status?: string;
  change_24h?: number;
  [key: string]: unknown;
}

export function useMarketData(pollInterval = 30_000) {
  const [stats, setStats] = useState<MarketStats | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, listingsRes] = await Promise.all([
        api.exchange.getMarketStatistics(),
        api.exchange.getActiveListings(),
      ]);
      setStats(statsRes as MarketStats);
      const arr = Array.isArray(listingsRes) ? listingsRes : (listingsRes as { items?: Listing[] })?.items ?? [];
      setListings(arr as Listing[]);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load market data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, pollInterval);
    return () => clearInterval(interval);
  }, [fetchData, pollInterval]);

  return { stats, listings, loading, error, refresh: fetchData };
}
