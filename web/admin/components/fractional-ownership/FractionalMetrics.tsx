/**
 * Fractional Metrics Component
 *
 * Displays aggregated fractional ownership metrics and trends.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface FractionalMetrics {
  total_listings: number;
  active_listings: number;
  fully_funded_listings: number;
  total_shareholders: number;
  total_shares_sold: number;
  total_funding_raised_usd: number;
  avg_funding_progress_pct: number;
  avg_share_price_usd: number;
  total_transactions_24h: number;
  volume_24h_usd: number;
}

interface FractionalMetricsProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function FractionalMetrics({ autoRefresh = false, refreshInterval = 60000 }: FractionalMetricsProps) {
  const [metrics, setMetrics] = useState<FractionalMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMetrics = async () => {
    try {
      const response = await request<{ ok: boolean; data: FractionalMetrics }>('/ops/fractional-ownership/metrics');
      if (response.ok && response.data) {
        setMetrics(response.data);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch metrics');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetrics();

    if (autoRefresh) {
      const interval = setInterval(fetchMetrics, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          <div className="grid grid-cols-4 gap-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="h-24 bg-arc-bg-2 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading metrics</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  if (!metrics) return null;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1">
        <h2 className="text-xl font-semibold text-arc-text-1">Fractional Ownership Metrics</h2>
        <p className="text-sm text-arc-text-2 mt-1">Platform-wide fractional ownership statistics</p>
      </div>

      <div className="p-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {/* Total Funding Raised */}
          <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
            <div className="text-sm font-medium text-arc-success mb-1">Total Raised</div>
            <div className="text-3xl font-bold text-arc-success">
              ${(metrics.total_funding_raised_usd / 1000).toFixed(0)}K
            </div>
            <div className="text-xs text-arc-success mt-1">Across {metrics.total_listings} listings</div>
          </div>

          {/* 24h Volume */}
          <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-info">
            <div className="text-sm font-medium text-arc-info mb-1">24h Volume</div>
            <div className="text-3xl font-bold text-arc-info">
              ${(metrics.volume_24h_usd / 1000).toFixed(1)}K
            </div>
            <div className="text-xs text-arc-info mt-1">{metrics.total_transactions_24h} transactions</div>
          </div>

          {/* Active Listings */}
          <div className="bg-arc-gold-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-gold-border">
            <div className="text-sm font-medium text-arc-gold-1 mb-1">Active Listings</div>
            <div className="text-3xl font-bold text-arc-gold-3">{metrics.active_listings}</div>
            <div className="text-xs text-arc-gold-1 mt-1">{metrics.fully_funded_listings} fully funded</div>
          </div>

          {/* Total Shareholders */}
          <div className="bg-arc-danger-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-danger">
            <div className="text-sm font-medium text-arc-danger mb-1">Shareholders</div>
            <div className="text-3xl font-bold text-arc-danger">{metrics.total_shareholders}</div>
            <div className="text-xs text-arc-danger mt-1">Unique investors</div>
          </div>

          {/* Shares Sold */}
          <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
            <div className="text-sm font-medium text-arc-success mb-1">Shares Sold</div>
            <div className="text-3xl font-bold text-arc-success">
              {(metrics.total_shares_sold / 1000).toFixed(1)}K
            </div>
            <div className="text-xs text-arc-success mt-1">Total shares purchased</div>
          </div>

          {/* Avg Share Price */}
          <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-info">
            <div className="text-sm font-medium text-arc-info mb-1">Avg Share Price</div>
            <div className="text-3xl font-bold text-arc-info">
              ${metrics.avg_share_price_usd.toFixed(2)}
            </div>
            <div className="text-xs text-arc-info mt-1">Per share</div>
          </div>

          {/* Avg Funding Progress */}
          <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-warning">
            <div className="text-sm font-medium text-arc-warning mb-1">Avg Progress</div>
            <div className="text-3xl font-bold text-arc-warning">
              {metrics.avg_funding_progress_pct.toFixed(1)}%
            </div>
            <div className="text-xs text-arc-warning mt-1">Funding completion</div>
          </div>

          {/* Completion Rate */}
          <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-warning">
            <div className="text-sm font-medium text-arc-warning mb-1">Success Rate</div>
            <div className="text-3xl font-bold text-arc-warning">
              {metrics.total_listings > 0
                ? ((metrics.fully_funded_listings / metrics.total_listings) * 100).toFixed(0)
                : 0}%
            </div>
            <div className="text-xs text-arc-gold-1 mt-1">Fully funded</div>
          </div>
        </div>
      </div>
    </div>
  );
}
