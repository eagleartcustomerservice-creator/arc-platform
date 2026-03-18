'use client';

/**
 * Financial Analytics Component
 *
 * Displays financial metrics, trends, and reporting
 */

import { useState, useEffect } from 'react';

interface FinancialMetrics {
  total_revenue: number;
  total_refunds: number;
  net_revenue: number;
  transaction_count: number;
  average_transaction: number;
  currency: string;
  period: string;
  provider_breakdown: {
    provider: string;
    revenue: number;
    count: number;
  }[];
  daily_revenue: {
    date: string;
    revenue: number;
  }[];
}

export function FinancialAnalytics() {
  const [metrics, setMetrics] = useState<FinancialMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [period, setPeriod] = useState<'7d' | '30d' | '90d' | '1y'>('30d');

  useEffect(() => {
    fetchMetrics();
  }, [period]);

  const fetchMetrics = async () => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/analytics/financial?period=${period}`);
      if (!response.ok) throw new Error('Failed to fetch metrics');

      const data = await response.json();
      setMetrics(data.metrics);
    } catch (error) {
      console.error('Failed to fetch financial metrics:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amount);
  };

  if (isLoading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
        <div className="text-center py-12 text-arc-text-3">
          Failed to load financial metrics
        </div>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="mb-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">Financial Analytics</h2>

          {/* Period Selector */}
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as any)}
            className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
          >
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="90d">Last 90 Days</option>
            <option value="1y">Last Year</option>
          </select>
        </div>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-gradient-to-br from-arc-success-dim to-arc-success-dim rounded-[var(--arc-radius-button)] p-6">
          <p className="text-sm font-medium text-arc-success mb-1">Total Revenue</p>
          <p className="text-3xl font-bold text-arc-success">
            {formatCurrency(metrics.total_revenue, metrics.currency)}
          </p>
        </div>

        <div className="bg-gradient-to-br from-arc-danger-dim to-arc-danger-dim rounded-[var(--arc-radius-button)] p-6">
          <p className="text-sm font-medium text-arc-danger mb-1">Total Refunds</p>
          <p className="text-3xl font-bold text-arc-danger">
            {formatCurrency(metrics.total_refunds, metrics.currency)}
          </p>
        </div>

        <div className="bg-gradient-to-br from-arc-info-dim to-arc-info-dim rounded-[var(--arc-radius-button)] p-6">
          <p className="text-sm font-medium text-arc-info mb-1">Net Revenue</p>
          <p className="text-3xl font-bold text-arc-info">
            {formatCurrency(metrics.net_revenue, metrics.currency)}
          </p>
        </div>
      </div>

      {/* Secondary Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        <div className="bg-arc-bg-1 rounded-[var(--arc-radius-button)] p-4">
          <p className="text-sm font-medium text-arc-text-2">Transaction Count</p>
          <p className="text-2xl font-semibold text-arc-text-1 mt-1">
            {metrics.transaction_count.toLocaleString()}
          </p>
        </div>

        <div className="bg-arc-bg-1 rounded-[var(--arc-radius-button)] p-4">
          <p className="text-sm font-medium text-arc-text-2">Average Transaction</p>
          <p className="text-2xl font-semibold text-arc-text-1 mt-1">
            {formatCurrency(metrics.average_transaction, metrics.currency)}
          </p>
        </div>
      </div>

      {/* Provider Breakdown */}
      <div className="mb-8">
        <h3 className="text-lg font-semibold mb-4">Revenue by Provider</h3>
        <div className="space-y-3">
          {metrics.provider_breakdown.map((provider) => {
            const percentage = (provider.revenue / metrics.total_revenue) * 100;
            return (
              <div key={provider.provider}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-arc-text-2 capitalize">
                    {provider.provider}
                  </span>
                  <span className="text-sm text-arc-text-2">
                    {formatCurrency(provider.revenue, metrics.currency)} ({provider.count} txns)
                  </span>
                </div>
                <div className="w-full bg-arc-bg-3 rounded-full h-2">
                  <div
                    className="bg-arc-info h-2 rounded-full"
                    style={{ width: `${percentage}%` }}
                  ></div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Daily Revenue Chart (Simple Bar Chart) */}
      <div>
        <h3 className="text-lg font-semibold mb-4">Daily Revenue Trend</h3>
        <div className="space-y-2">
          {metrics.daily_revenue.map((day) => {
            const maxRevenue = Math.max(...metrics.daily_revenue.map(d => d.revenue));
            const width = maxRevenue > 0 ? (day.revenue / maxRevenue) * 100 : 0;

            return (
              <div key={day.date} className="flex items-center gap-3">
                <span className="text-xs text-arc-text-3 w-16 shrink-0 text-right">
                  {new Date(day.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
                <div className="flex-1 bg-arc-bg-3 rounded-full h-5 min-w-0">
                  <div
                    className="bg-arc-info hover:bg-arc-info rounded-full h-5 transition-all cursor-pointer"
                    style={{ width: `${width}%` }}
                    title={`${day.date}: ${formatCurrency(day.revenue, metrics.currency)}`}
                  />
                </div>
                <span className="text-xs text-arc-text-2 w-20 shrink-0">
                  {formatCurrency(day.revenue, metrics.currency)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Export Button */}
      <div className="mt-8 pt-6 border-t border-arc-border-1">
        <button
          onClick={() => alert('Export financial report (TODO: implement CSV/PDF export)')}
          className="w-full px-4 py-3 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium"
        >
          Export Financial Report
        </button>
      </div>
    </div>
  );
}
