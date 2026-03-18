'use client';
import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

export function MarketplaceMetrics({ autoRefresh = false, refreshInterval = 30000 }) {
  const [metrics, setMetrics] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetch = async () => {
      try {
        const res = await request<any>('/ops/marketplace/statistics');
        if (res.ok) setMetrics(res.data);
      } catch {}
      setLoading(false);
    };
    fetch();
    if (autoRefresh) {
      const interval = setInterval(fetch, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  if (loading) return <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-8 animate-pulse"><div className="h-24 bg-arc-bg-2 rounded"></div></div>;
  if (!metrics) return null;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border p-6">
      <h2 className="text-xl font-semibold mb-4">Marketplace Statistics</h2>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-arc-success-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-success">
          <div className="text-sm text-arc-success mb-1">24h Volume</div>
          <div className="text-2xl font-bold text-arc-success">${(metrics.volume_24h_usd || 0).toLocaleString()}</div>
          <div className="text-xs text-arc-success mt-1">{metrics.trade_count_24h || 0} trades</div>
        </div>
        <div className="bg-arc-info-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-info">
          <div className="text-sm text-arc-info mb-1">Active Orders</div>
          <div className="text-2xl font-bold text-arc-info">{metrics.active_orders || 0}</div>
        </div>
        <div className="bg-arc-gold-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-gold-border">
          <div className="text-sm text-arc-gold-1 mb-1">Traders (24h)</div>
          <div className="text-2xl font-bold text-arc-gold-3">{metrics.unique_traders_24h || 0}</div>
        </div>
        <div className="bg-arc-warning-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-warning">
          <div className="text-sm text-arc-warning mb-1">Platform Fees</div>
          <div className="text-2xl font-bold text-arc-warning">${(metrics.total_platform_fees_usd || 0).toLocaleString()}</div>
          <div className="text-xs text-arc-gold-1 mt-1">Total collected</div>
        </div>
        <div className="bg-arc-danger-dim rounded-[var(--arc-radius-button)] p-4 border border-arc-danger">
          <div className="text-sm text-arc-danger mb-1">Avg Trade Size</div>
          <div className="text-2xl font-bold text-arc-danger">
            ${metrics.trade_count_24h > 0 ? Math.floor(metrics.volume_24h_usd / metrics.trade_count_24h) : 0}
          </div>
        </div>
      </div>
    </div>
  );
}
