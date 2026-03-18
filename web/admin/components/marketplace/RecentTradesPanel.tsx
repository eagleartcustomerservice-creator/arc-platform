/**
 * Recent Trades Panel Component
 *
 * Live feed of executed trades across all listings.
 */

'use client';

import { useState, useEffect } from 'react';
import { request } from '../../lib/api-client';

interface Trade {
  trade_id: string;
  master_title: string;
  buyer_name: string;
  seller_name: string;
  shares_quantity: number;
  price_per_share_usd: number;
  total_value_usd: number;
  matched_at: string;
  settlement_status: string;
}

export function RecentTradesPanel({ autoRefresh = false, refreshInterval = 10000 }) {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchTrades();

    if (autoRefresh) {
      const interval = setInterval(fetchTrades, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const fetchTrades = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await request<any>('/ops/marketplace/trades?limit=20');
      if (res.ok && res.data) {
        setTrades(res.data.trades || []);
      } else {
        setError('Failed to load trades');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load trades');
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig: Record<string, { label: string; color: string }> = {
      pending: { label: 'Pending', color: 'bg-arc-warning-dim text-arc-warning' },
      escrow_funded: { label: 'Escrow Funded', color: 'bg-arc-info-dim text-arc-info' },
      shares_transferred: { label: 'Transferring', color: 'bg-arc-gold-dim text-arc-gold-3' },
      completed: { label: 'Completed', color: 'bg-arc-success-dim text-arc-success' },
      failed: { label: 'Failed', color: 'bg-arc-danger-dim text-arc-danger' },
    };

    const config = statusConfig[status] || { label: status, color: 'bg-arc-bg-2 text-arc-text-1' };

    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${config.color}`}>
        {config.label}
      </span>
    );
  };

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;

    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Recent Trades</h2>
          <p className="text-sm text-arc-text-2 mt-1">Live feed of executed trades</p>
        </div>
        <button
          onClick={fetchTrades}
          disabled={loading}
          className="px-3 py-2 text-sm font-medium text-arc-info hover:bg-arc-info-dim rounded-[var(--arc-radius-button)] transition-colors disabled:opacity-50"
        >
          {loading ? '⟳ Refreshing...' : '⟳ Refresh'}
        </button>
      </div>

      <div className="p-6">
        {error && (
          <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-4 mb-4">
            <p className="text-arc-danger text-sm">⚠️ {error}</p>
          </div>
        )}

        {loading && trades.length === 0 ? (
          <div className="text-center py-8">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-arc-info border-r-transparent"></div>
            <p className="text-sm text-arc-text-2 mt-2">Loading trades...</p>
          </div>
        ) : trades.length === 0 ? (
          <div className="text-center py-12">
            <div className="text-4xl mb-3">📊</div>
            <p className="text-arc-text-2 font-medium">No trades yet</p>
            <p className="text-sm text-arc-text-3 mt-1">Be the first to trade!</p>
          </div>
        ) : (
          <div className="space-y-3">
            {trades.map((trade) => (
              <div
                key={trade.trade_id}
                className="border border-arc-border-1 rounded-[var(--arc-radius-button)] p-4 hover:bg-arc-bg-1 transition-colors"
              >
                <div className="flex items-start justify-between mb-2">
                  <div className="flex-1">
                    <div className="font-semibold text-arc-text-1 text-sm mb-1">
                      {trade.master_title}
                    </div>
                    <div className="text-xs text-arc-text-2">
                      <span className="font-medium text-arc-success">{trade.buyer_name}</span>
                      {' ← '}
                      <span className="font-medium text-arc-danger">{trade.seller_name}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-arc-text-1">
                      ${trade.total_value_usd.toFixed(2)}
                    </div>
                    <div className="text-xs text-arc-text-3">
                      {formatTime(trade.matched_at)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-arc-border-1">
                  <div className="flex items-center gap-4 text-xs text-arc-text-2">
                    <div>
                      <span className="font-medium">{trade.shares_quantity.toLocaleString()}</span> shares
                    </div>
                    <div>
                      @ <span className="font-medium">${trade.price_per_share_usd.toFixed(2)}</span>/share
                    </div>
                  </div>
                  <div>
                    {getStatusBadge(trade.settlement_status)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {trades.length > 0 && (
          <div className="mt-6 pt-4 border-t border-arc-border-1 text-center">
            <p className="text-xs text-arc-text-3">
              Showing last {trades.length} trades • Auto-refresh: {autoRefresh ? 'ON' : 'OFF'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
