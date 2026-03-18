/**
 * User Orders Panel Component
 *
 * Display and manage user's active and historical orders.
 */

'use client';

import { useState, useEffect } from 'react';
import { request } from '../../lib/api-client';

interface Order {
  order_id: string;
  master_title: string;
  order_type: 'buy' | 'sell';
  order_status: string;
  shares_quantity: number;
  shares_filled: number;
  shares_remaining: number;
  price_per_share_usd: number;
  total_value_usd: number;
  platform_fee_usd: number;
  is_limit_order: boolean;
  created_at: string;
  filled_at: string | null;
}

export function UserOrdersPanel({ autoRefresh = false, refreshInterval = 15000 }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);

  useEffect(() => {
    fetchOrders();

    if (autoRefresh) {
      const interval = setInterval(fetchOrders, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [statusFilter, autoRefresh, refreshInterval]);

  const fetchOrders = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await request<any>(`/ops/marketplace/orders?status=${statusFilter}&limit=50`);
      if (res.ok && res.data) {
        setOrders(res.data.orders || []);
      } else {
        setError('Failed to load orders');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!confirm('Are you sure you want to cancel this order?')) return;

    setCancellingOrderId(orderId);

    try {
      const res = await request<any>(`/ops/marketplace/orders/${orderId}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        // Refresh orders after successful cancellation
        await fetchOrders();
      } else {
        alert(`Failed to cancel order: ${res.error?.reason || 'Unknown error'}`);
      }
    } catch (err) {
      alert(`Failed to cancel order: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setCancellingOrderId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig: Record<string, { label: string; color: string }> = {
      open: { label: 'Open', color: 'bg-arc-info-dim text-arc-info' },
      partially_filled: { label: 'Partially Filled', color: 'bg-arc-gold-dim text-arc-gold-3' },
      filled: { label: 'Filled', color: 'bg-arc-success-dim text-arc-success' },
      cancelled: { label: 'Cancelled', color: 'bg-arc-bg-2 text-arc-text-1' },
      expired: { label: 'Expired', color: 'bg-arc-danger-dim text-arc-danger' },
    };

    const config = statusConfig[status] || { label: status, color: 'bg-arc-bg-2 text-arc-text-1' };

    return (
      <span className={`px-2 py-1 rounded-full text-xs font-medium ${config.color}`}>
        {config.label}
      </span>
    );
  };

  const formatDate = (timestamp: string) => {
    const date = new Date(timestamp);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const canCancelOrder = (order: Order) => {
    return order.order_status === 'open' || order.order_status === 'partially_filled';
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-arc-text-1">Your Orders</h2>
            <p className="text-sm text-arc-text-2 mt-1">Manage your buy and sell orders</p>
          </div>
          <button
            onClick={fetchOrders}
            disabled={loading}
            className="px-3 py-2 text-sm font-medium text-arc-info hover:bg-arc-info-dim rounded-[var(--arc-radius-button)] transition-colors disabled:opacity-50"
          >
            {loading ? '⟳ Refreshing...' : '⟳ Refresh'}
          </button>
        </div>
      </div>

      <div className="p-6">
        {/* Status Filter */}
        <div className="mb-6">
          <label className="block text-sm font-medium text-arc-text-2 mb-2">Filter by Status</label>
          <div className="flex gap-2 flex-wrap">
            {['all', 'open', 'partially_filled', 'filled', 'cancelled'].map((status) => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-4 py-2 rounded-[var(--arc-radius-button)] text-sm font-medium transition-colors ${
                  statusFilter === status
                    ? 'bg-arc-info text-white'
                    : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
                }`}
              >
                {status.charAt(0).toUpperCase() + status.slice(1).replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-4 mb-4">
            <p className="text-arc-danger text-sm">⚠️ {error}</p>
          </div>
        )}

        {loading && orders.length === 0 ? (
          <div className="text-center py-8">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-arc-info border-r-transparent"></div>
            <p className="text-sm text-arc-text-2 mt-2">Loading orders...</p>
          </div>
        ) : orders.length === 0 ? (
          <div className="text-center py-12">
            <div className="text-4xl mb-3">📋</div>
            <p className="text-arc-text-2 font-medium">No orders found</p>
            <p className="text-sm text-arc-text-3 mt-1">
              {statusFilter === 'all' ? 'Place your first order to get started!' : `No ${statusFilter} orders`}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-arc-border-1 text-left">
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider">
                    Artwork
                  </th>
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider">
                    Type
                  </th>
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider">
                    Order Type
                  </th>
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider text-right">
                    Quantity
                  </th>
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider text-right">
                    Price
                  </th>
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider text-right">
                    Total Value
                  </th>
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider">
                    Created
                  </th>
                  <th className="pb-3 text-xs font-semibold text-arc-text-2 uppercase tracking-wider text-center">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-arc-border-1">
                {orders.map((order) => (
                  <tr key={order.order_id} className="hover:bg-arc-bg-1">
                    <td className="py-4 text-sm font-medium text-arc-text-1">
                      {order.master_title}
                    </td>
                    <td className="py-4">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-semibold ${
                          order.order_type === 'buy'
                            ? 'bg-arc-success-dim text-arc-success'
                            : 'bg-arc-danger-dim text-arc-danger'
                        }`}
                      >
                        {order.order_type === 'buy' ? '🟢 Buy' : '🔴 Sell'}
                      </span>
                    </td>
                    <td className="py-4 text-sm text-arc-text-2">
                      {order.is_limit_order ? 'Limit' : 'Market'}
                    </td>
                    <td className="py-4 text-sm text-right">
                      <div className="font-medium text-arc-text-1">
                        {order.shares_filled.toLocaleString()} / {order.shares_quantity.toLocaleString()}
                      </div>
                      {order.shares_remaining > 0 && (
                        <div className="text-xs text-arc-text-3">
                          {order.shares_remaining.toLocaleString()} remaining
                        </div>
                      )}
                    </td>
                    <td className="py-4 text-sm text-right font-medium text-arc-text-1">
                      ${order.price_per_share_usd.toFixed(2)}
                    </td>
                    <td className="py-4 text-sm text-right font-semibold text-arc-text-1">
                      ${order.total_value_usd.toFixed(2)}
                    </td>
                    <td className="py-4">
                      {getStatusBadge(order.order_status)}
                    </td>
                    <td className="py-4 text-xs text-arc-text-2">
                      {formatDate(order.created_at)}
                    </td>
                    <td className="py-4 text-center">
                      {canCancelOrder(order) && (
                        <button
                          onClick={() => handleCancelOrder(order.order_id)}
                          disabled={cancellingOrderId === order.order_id}
                          className="px-3 py-1 text-xs font-medium text-arc-danger hover:bg-arc-danger-dim rounded transition-colors disabled:opacity-50"
                        >
                          {cancellingOrderId === order.order_id ? 'Cancelling...' : 'Cancel'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {orders.length > 0 && (
          <div className="mt-6 pt-4 border-t border-arc-border-1">
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <span className="text-arc-text-2">Total Orders:</span>
                <span className="ml-2 font-semibold text-arc-text-1">{orders.length}</span>
              </div>
              <div>
                <span className="text-arc-text-2">Total Volume:</span>
                <span className="ml-2 font-semibold text-arc-text-1">
                  ${orders.reduce((sum, o) => sum + o.total_value_usd, 0).toFixed(2)}
                </span>
              </div>
              <div>
                <span className="text-arc-text-2">Platform Fees:</span>
                <span className="ml-2 font-semibold text-arc-text-1">
                  ${orders.reduce((sum, o) => sum + o.platform_fee_usd, 0).toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
