/**
 * Loan Revenue Metrics Component
 *
 * Displays aggregated exhibition loan revenue and performance metrics.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface RevenueMetrics {
  total_loans: number;
  active_loans: number;
  total_revenue_usd: number;
  revenue_last_30_days: number;
  avg_loan_value: number;
  avg_loan_duration_days: number;
  top_institution: string;
  pending_applications: number;
}

interface LoanRevenueMetricsProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function LoanRevenueMetrics({ autoRefresh = false, refreshInterval = 60000 }: LoanRevenueMetricsProps) {
  const [metrics, setMetrics] = useState<RevenueMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMetrics = async () => {
    try {
      const response = await request<{ ok: boolean; data: RevenueMetrics }>('/ops/exhibition-loans/metrics');
      if (response.ok && response.data) {
        setMetrics(response.data);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch revenue metrics');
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
        <p className="text-arc-danger font-semibold">⚠️ Error loading revenue metrics</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  if (!metrics) return null;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1">
        <h2 className="text-xl font-semibold text-arc-text-1">Exhibition Loan Revenue</h2>
        <p className="text-sm text-arc-text-2 mt-1">Performance metrics and revenue tracking</p>
      </div>

      <div className="p-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          {/* Total Revenue */}
          <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
            <div className="text-sm font-medium text-arc-success mb-1">Total Revenue</div>
            <div className="text-3xl font-bold text-arc-success">
              ${(metrics.total_revenue_usd / 1000).toFixed(0)}K
            </div>
            <div className="text-xs text-arc-success mt-1">All-time earnings</div>
          </div>

          {/* Last 30 Days */}
          <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-info">
            <div className="text-sm font-medium text-arc-info mb-1">Last 30 Days</div>
            <div className="text-3xl font-bold text-arc-info">
              ${(metrics.revenue_last_30_days / 1000).toFixed(0)}K
            </div>
            <div className="text-xs text-arc-info mt-1">Recent revenue</div>
          </div>

          {/* Active Loans */}
          <div className="bg-arc-gold-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-gold-border">
            <div className="text-sm font-medium text-arc-gold-1 mb-1">Active Loans</div>
            <div className="text-3xl font-bold text-arc-gold-3">{metrics.active_loans}</div>
            <div className="text-xs text-arc-gold-1 mt-1">{metrics.total_loans} total loans</div>
          </div>

          {/* Pending Applications */}
          <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-warning">
            <div className="text-sm font-medium text-arc-warning mb-1">Pending</div>
            <div className="text-3xl font-bold text-arc-warning">{metrics.pending_applications}</div>
            <div className="text-xs text-arc-gold-1 mt-1">Awaiting approval</div>
          </div>

          {/* Average Loan Value */}
          <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
            <div className="text-sm font-medium text-arc-success mb-1">Avg Loan Value</div>
            <div className="text-3xl font-bold text-arc-success">
              ${(metrics.avg_loan_value / 1000).toFixed(0)}K
            </div>
            <div className="text-xs text-arc-success mt-1">Per exhibition</div>
          </div>

          {/* Average Duration */}
          <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-info">
            <div className="text-sm font-medium text-arc-info mb-1">Avg Duration</div>
            <div className="text-3xl font-bold text-arc-info">{metrics.avg_loan_duration_days}</div>
            <div className="text-xs text-arc-info mt-1">Days per loan</div>
          </div>

          {/* Top Institution */}
          <div className="col-span-2 bg-arc-danger-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-danger">
            <div className="text-sm font-medium text-arc-danger mb-1">Top Institution</div>
            <div className="text-xl font-bold text-arc-danger">{metrics.top_institution || 'N/A'}</div>
            <div className="text-xs text-arc-danger mt-1">Most active borrower</div>
          </div>
        </div>
      </div>
    </div>
  );
}
