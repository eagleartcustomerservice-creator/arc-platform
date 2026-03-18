'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { PurchaseOrder } from '@arc/shared/lib/types';

type StatusFilter = 'all' | 'draft' | 'sent' | 'partial' | 'received' | 'cancelled';
type SortField = 'po_number' | 'vendor' | 'date' | 'total' | 'status';
type SortDir = 'asc' | 'desc';

function StatusBadge({ status }: { status: PurchaseOrder['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    sent: 'bg-blue-500/10 text-blue-400',
    partial: 'bg-amber-500/10 text-amber-400',
    received: 'bg-emerald-500/10 text-emerald-400',
    cancelled: 'bg-red-500/10 text-red-400',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function formatCents(cents: number): string {
  return '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function PurchaseOrdersPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminPurchaseOrders.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const orders: PurchaseOrder[] = data?.data?.orders ?? [];

  // KPIs
  const openCount = orders.filter((o) => o.status === 'sent' || o.status === 'partial').length;
  const pendingReceiptCount = orders.filter((o) => o.status === 'sent').length;
  const totalValueCents = orders.reduce((sum, o) => sum + o.total_cents, 0);

  // Filter + Search + Sort
  const filtered = useMemo(() => {
    let result = orders;
    if (statusFilter !== 'all') {
      result = result.filter((o) => o.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (o) =>
          (o.po_number || '').toLowerCase().includes(q) ||
          (o.vendor_name || '').toLowerCase().includes(q) ||
          (o.notes || '').toLowerCase().includes(q),
      );
    }
    result = [...result].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'po_number') {
        cmp = (a.po_number || '').localeCompare(b.po_number || '');
      } else if (sortField === 'vendor') {
        cmp = (a.vendor_name || '').localeCompare(b.vendor_name || '');
      } else if (sortField === 'date') {
        cmp = new Date(a.order_date || a.created_at).getTime() - new Date(b.order_date || b.created_at).getTime();
      } else if (sortField === 'total') {
        cmp = a.total_cents - b.total_cents;
      } else if (sortField === 'status') {
        cmp = a.status.localeCompare(b.status);
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return result;
  }, [orders, statusFilter, search, sortField, sortDir]);

  const statusCounts: Record<StatusFilter, number> = {
    all: orders.length,
    draft: orders.filter((o) => o.status === 'draft').length,
    sent: orders.filter((o) => o.status === 'sent').length,
    partial: orders.filter((o) => o.status === 'partial').length,
    received: orders.filter((o) => o.status === 'received').length,
    cancelled: orders.filter((o) => o.status === 'cancelled').length,
  };

  const tabs: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'draft', label: 'Draft' },
    { key: 'sent', label: 'Sent' },
    { key: 'partial', label: 'Partial' },
    { key: 'received', label: 'Received' },
    { key: 'cancelled', label: 'Cancelled' },
  ];

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const SortIcon = ({ field }: { field: SortField }) => (
    <svg className={`inline h-3 w-3 ml-1 ${sortField === field ? 'text-[#b17ce3]' : 'text-arc-text-3 opacity-40'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      {sortField === field && sortDir === 'asc'
        ? <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
        : <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
      }
    </svg>
  );

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Purchase Orders</h1>
          <p className="mt-2 text-arc-text-2">
            Track and manage vendor purchase orders
          </p>
        </div>
        <Link
          href="/purchase-orders/new"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Purchase Order
        </Link>
      </div>

      {/* Loading */}
      {(isLoading || authLoading) && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400">
          {error}
        </div>
      )}

      {!isLoading && !authLoading && !error && (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-8">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total POs</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                {orders.length}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Open</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {openCount}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Pending Receipt</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-amber-400">
                {pendingReceiptCount}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total Value</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-[#b17ce3]">
                {formatCents(totalValueCents)}
              </p>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <input
              type="text"
              placeholder="Search by PO#, vendor, notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full max-w-md bg-arc-bg-2 border border-arc-border-1 rounded-lg px-4 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
            />
          </div>

          {/* Status Filter Tabs */}
          <div className="flex gap-1 border-b border-arc-border-1 mb-6 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px whitespace-nowrap ${
                  statusFilter === tab.key
                    ? 'border-[#b17ce3] text-[#b17ce3]'
                    : 'border-transparent text-arc-text-3 hover:text-arc-text-1'
                }`}
              >
                {tab.label}
                <span className="ml-1.5 text-xs opacity-60">({statusCounts[tab.key]})</span>
              </button>
            ))}
          </div>

          {/* Purchase Orders Table */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            {/* Table Header */}
            <div className="hidden lg:grid grid-cols-[100px_1fr_100px_100px_100px_90px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <button onClick={() => handleSort('po_number')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                PO # <SortIcon field="po_number" />
              </button>
              <button onClick={() => handleSort('vendor')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                Vendor <SortIcon field="vendor" />
              </button>
              <button onClick={() => handleSort('date')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                Order Date <SortIcon field="date" />
              </button>
              <span className="text-left">Expected</span>
              <button onClick={() => handleSort('total')} className="text-right cursor-pointer hover:text-arc-text-1 transition-colors">
                Total <SortIcon field="total" />
              </button>
              <button onClick={() => handleSort('status')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                Status <SortIcon field="status" />
              </button>
            </div>

            {filtered.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {filtered.map((order) => (
                  <Link
                    key={order.po_id}
                    href={`/purchase-orders/${order.po_id}`}
                    className="grid grid-cols-1 lg:grid-cols-[100px_1fr_100px_100px_100px_90px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <span className="text-sm font-mono text-arc-text-1">
                      {order.po_number || '--'}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">
                        {order.vendor_name || '--'}
                      </p>
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {order.order_date
                        ? new Date(order.order_date).toLocaleDateString()
                        : '--'}
                    </span>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {order.expected_date
                        ? new Date(order.expected_date).toLocaleDateString()
                        : '--'}
                    </span>
                    <span className="text-sm font-mono tabular-nums text-arc-text-1 lg:text-right">
                      {formatCents(order.total_cents)}
                    </span>
                    <div>
                      <StatusBadge status={order.status} />
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-arc-text-3">
                  {statusFilter === 'all' && !search.trim()
                    ? 'No purchase orders yet.'
                    : search.trim()
                      ? 'No purchase orders match your search.'
                      : `No ${statusFilter} purchase orders.`}
                </p>
                {statusFilter === 'all' && !search.trim() && (
                  <Link
                    href="/purchase-orders/new"
                    className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    Create Your First Purchase Order
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Result Count */}
          {filtered.length > 0 && (
            <p className="mt-4 text-xs text-arc-text-3 text-right">
              Showing {filtered.length} of {orders.length} purchase order{orders.length !== 1 ? 's' : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}
