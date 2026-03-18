'use client';

import { useState, useMemo } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { Tabs } from '@arc/shared/components/Tabs';
import type { TabItem } from '@arc/shared/components/Tabs';
import { SkeletonTable, SkeletonKpiRow } from '@arc/shared/components/Skeleton';
import { Pagination } from '@arc/shared/components/Pagination';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STATUS_TABS: TabItem[] = [
  { id: 'All', label: 'All' },
  { id: 'Pending', label: 'Pending' },
  { id: 'Processing', label: 'Processing' },
  { id: 'Shipped', label: 'Shipped' },
  { id: 'Delivered', label: 'Delivered' },
  { id: 'Cancelled', label: 'Cancelled' },
];

function OrderStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    pending: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    processing: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    printing: 'bg-arc-gold-3/10 text-arc-gold-2 border-arc-gold-border/20',
    shipped: 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border',
    delivered: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    cancelled: 'text-arc-danger bg-arc-danger-dim border-arc-danger/25',
    refunded: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.pending}`}>
      {status || 'Pending'}
    </span>
  );
}

const PAGE_SIZE = 20;

export default function OrdersPage() {
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);

  const { data, isLoading, error } = useApi(
    () => api.printOrders.list(),
    [],
  );

  const orders = data ?? [];
  const filtered = statusFilter === 'All'
    ? orders
    : orders.filter((o) => (o.status || '').toLowerCase() === statusFilter.toLowerCase());

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page],
  );

  const totalRevenue = 0; // PrintOrder doesn't carry total_cents; revenue comes from financials

  // Reset page when filter changes
  const handleFilterChange = (tabId: string) => {
    setStatusFilter(tabId);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">Orders</h1>
          <p className="mt-1 text-sm text-arc-text-3">Print orders and marketplace transactions</p>
        </div>
      </header>

      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total Orders', value: orders.length.toString(), color: 'text-arc-text-1' },
          { label: 'Revenue', value: `$${(totalRevenue / 100).toFixed(0)}`, color: 'text-arc-gold-1' },
          { label: 'Pending', value: orders.filter((o) => (o.status || '').toLowerCase() === 'pending').length.toString(), color: 'text-arc-warning' },
          { label: 'Shipped', value: orders.filter((o) => (o.status || '').toLowerCase() === 'shipped').length.toString(), color: 'text-arc-success' },
        ].map((stat) => (
          <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
            <p className={`text-xl font-display font-bold tabular-nums ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Status Tabs */}
      <Tabs
        tabs={STATUS_TABS}
        value={statusFilter}
        onChange={handleFilterChange}
        variant="pills"
        size="sm"
      />

      {isLoading && (
        <>
          <SkeletonKpiRow count={4} className="grid-cols-2 sm:grid-cols-4" />
          <SkeletonTable rows={6} columns={6} />
        </>
      )}

      {error && <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">{error}</div>}

      {!isLoading && !error && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="hidden sm:grid grid-cols-[auto_2fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-arc-border-1 bg-arc-bg-1">
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Order</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Customer</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Status</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Total</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Date</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Items</span>
          </div>

          {paginated.length > 0 ? (
            <div className="divide-y divide-arc-border-1">
              {paginated.map((order) => (
                <div key={order.order_id} className="grid grid-cols-1 sm:grid-cols-[auto_2fr_1fr_1fr_1fr_auto] gap-2 sm:gap-4 px-5 py-3 hover:bg-arc-bg-3/40 transition-colors">
                  <span className="text-sm font-mono text-arc-gold-1">#{order.order_id.slice(-6).toUpperCase()}</span>
                  <span className="text-sm text-arc-text-1 truncate">{order.customer_name || order.buyer_name || '—'}</span>
                  <div><OrderStatusBadge status={order.status} /></div>
                  <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1">${((order.total_cents || 0) / 100).toFixed(2)}</span>
                  <span className="text-xs text-arc-text-3">{order.created_at ? new Date(order.created_at).toLocaleDateString() : '—'}</span>
                  <span className="text-sm text-arc-text-2 font-mono tabular-nums">{order.item_count ?? order.line_items?.length ?? '—'}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-16 text-center"><p className="text-sm text-arc-text-3">No orders found.</p></div>
          )}
        </div>
      )}

      {/* Pagination */}
      {!isLoading && !error && totalPages > 1 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
          className="mt-4"
        />
      )}
    </div>
  );
}
