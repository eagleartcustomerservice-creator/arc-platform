/**
 * Recent Share Transactions Component
 *
 * Real-time feed of share purchase/sale transactions.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';

interface ShareTransaction {
  transaction_id: string;
  listing_id: string;
  master_title: string;
  transaction_type: 'purchase' | 'sale' | 'transfer';
  buyer_name: string;
  shares_quantity: number;
  price_per_share_usd: number;
  total_amount_usd: number;
  payment_status: string;
  transaction_at: string;
}

interface RecentShareTransactionsProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function RecentShareTransactions({ autoRefresh = false, refreshInterval = 15000 }: RecentShareTransactionsProps) {
  const [transactions, setTransactions] = useState<ShareTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTransactions = async () => {
    try {
      const response = await request<{ ok: boolean; data: { transactions: ShareTransaction[] } }>(
        '/ops/fractional-ownership/transactions?limit=30'
      );
      if (response.ok && response.data) {
        setTransactions(response.data.transactions || []);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch transactions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTransactions();

    if (autoRefresh) {
      const interval = setInterval(fetchTransactions, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const getTypeBadge = (type: string) => {
    const badges: Record<string, { color: string; icon: string }> = {
      purchase: { color: 'bg-arc-success-dim text-arc-success', icon: '💰' },
      sale: { color: 'bg-arc-info-dim text-arc-info', icon: '💵' },
      transfer: { color: 'bg-arc-gold-dim text-arc-gold-3', icon: '🔄' },
    };
    const badge = badges[type] || badges.purchase;
    return (
      <span className={`px-2 py-1 ${badge.color} text-xs font-semibold rounded flex items-center gap-1`}>
        <span>{badge.icon}</span>
        {type}
      </span>
    );
  };

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1 p-8">
        <div className="animate-pulse space-y-3">
          <div className="h-4 bg-arc-bg-3 rounded w-1/4"></div>
          {[...Array(10)].map((_, i) => (
            <div key={i} className="h-16 bg-arc-bg-2 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-6">
        <p className="text-arc-danger font-semibold">⚠️ Error loading transactions</p>
        <p className="text-arc-danger text-sm mt-1">{error}</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Recent Share Transactions</h2>
          <p className="text-sm text-arc-text-2 mt-1">Real-time share trading activity</p>
        </div>
        {autoRefresh && (
          <span className="px-3 py-1 bg-arc-info-dim text-arc-info text-xs font-semibold rounded-full animate-pulse">
            ● Live
          </span>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-arc-bg-1">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Time</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Artwork</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Buyer</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Type</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Shares</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Price/Share</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Total</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-arc-text-3 uppercase">Status</th>
            </tr>
          </thead>
          <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-6 py-12 text-center">
                  <div className="text-4xl mb-3">📊</div>
                  <p className="text-arc-text-2">No transactions yet</p>
                  <p className="text-arc-text-3 text-sm mt-1">Share purchases will appear here</p>
                </td>
              </tr>
            ) : (
              transactions.map((tx) => (
                <tr key={tx.transaction_id} className="hover:bg-arc-bg-1">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-arc-text-2">
                      {new Date(tx.transaction_at).toLocaleTimeString()}
                    </div>
                    <div className="text-xs text-arc-text-3">
                      {new Date(tx.transaction_at).toLocaleDateString()}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="text-sm font-medium text-arc-text-1">{tx.master_title}</div>
                  </td>
                  <td className="px-6 py-4 text-sm text-arc-text-2">{tx.buyer_name}</td>
                  <td className="px-6 py-4">{getTypeBadge(tx.transaction_type)}</td>
                  <td className="px-6 py-4 text-sm text-arc-text-1 font-semibold">
                    {tx.shares_quantity.toLocaleString()}
                  </td>
                  <td className="px-6 py-4 text-sm text-arc-text-2">
                    ${tx.price_per_share_usd.toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-sm text-arc-success font-semibold">
                    ${tx.total_amount_usd.toLocaleString()}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`px-2 py-1 text-xs font-semibold rounded ${
                        tx.payment_status === 'completed'
                          ? 'bg-arc-success-dim text-arc-success'
                          : tx.payment_status === 'processing'
                          ? 'bg-arc-info-dim text-arc-info'
                          : 'bg-arc-warning-dim text-arc-warning'
                      }`}
                    >
                      {tx.payment_status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
