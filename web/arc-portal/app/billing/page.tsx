'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Invoice } from '@arc/shared/lib/types';

type StatusFilter = 'all' | 'draft' | 'open' | 'paid' | 'void' | 'overdue';

function StatusBadge({ status, isOverdue }: { status: Invoice['status']; isOverdue?: boolean }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    open: isOverdue
      ? 'bg-red-500/10 text-red-400'
      : 'bg-amber-500/10 text-amber-400',
    paid: 'bg-emerald-500/10 text-emerald-400',
    void: 'bg-arc-bg-3 text-arc-text-3 line-through',
  };

  const label = isOverdue && status === 'open' ? 'Overdue' : status.charAt(0).toUpperCase() + status.slice(1);

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {label}
    </span>
  );
}

export default function BillingPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminBilling.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const { data: exceptionsData } = useApi(
    () => (isAuthenticated ? api.adminBilling.exceptions() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const invoices: Invoice[] = data?.data?.invoices ?? [];
  const exceptions = exceptionsData?.data?.exceptions ?? [];

  // KPIs
  const totalDueCents = invoices
    .filter((inv) => inv.status === 'open')
    .reduce((sum, inv) => sum + inv.total_cents, 0);

  const paidThisMonthCents = invoices
    .filter((inv) => {
      if (inv.status !== 'paid' || !inv.paid_at) return false;
      const paid = new Date(inv.paid_at);
      const now = new Date();
      return paid.getMonth() === now.getMonth() && paid.getFullYear() === now.getFullYear();
    })
    .reduce((sum, inv) => sum + inv.total_cents, 0);

  const overdueCount = invoices.filter(
    (inv) => inv.status === 'open' && inv.is_overdue,
  ).length;

  const openExceptionCount = exceptions.filter((e) => e.status === 'open').length;

  // Filter by status + search + date range
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return invoices.filter((inv) => {
      // Status filter
      if (statusFilter === 'overdue') {
        if (!(inv.status === 'open' && inv.is_overdue)) return false;
      } else if (statusFilter !== 'all') {
        if (inv.status !== statusFilter) return false;
      }

      // Search filter — matches invoice number, account id, amount
      if (q) {
        const numberMatch = inv.invoice_number?.toLowerCase().includes(q);
        const accountMatch = inv.account_id.toLowerCase().includes(q);
        const amountStr = (inv.total_cents / 100).toFixed(2);
        const amountMatch = amountStr.includes(q);
        if (!numberMatch && !accountMatch && !amountMatch) return false;
      }

      // Date range filter — based on created_at
      if (dateFrom) {
        const invDate = (inv.issued_at || inv.created_at).slice(0, 10);
        if (invDate < dateFrom) return false;
      }
      if (dateTo) {
        const invDate = (inv.issued_at || inv.created_at).slice(0, 10);
        if (invDate > dateTo) return false;
      }

      return true;
    });
  }, [invoices, statusFilter, search, dateFrom, dateTo]);

  const tabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: invoices.length },
    { key: 'draft', label: 'Draft', count: invoices.filter((i) => i.status === 'draft').length },
    { key: 'open', label: 'Open', count: invoices.filter((i) => i.status === 'open' && !i.is_overdue).length },
    { key: 'overdue', label: 'Overdue', count: overdueCount },
    { key: 'paid', label: 'Paid', count: invoices.filter((i) => i.status === 'paid').length },
    { key: 'void', label: 'Void', count: invoices.filter((i) => i.status === 'void').length },
  ];

  const formatCurrency = (cents: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

  const hasFilters = search || dateFrom || dateTo;

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Billing &amp; Invoices</h1>
          <p className="mt-2 text-arc-text-2">
            Create, manage, and track invoices across all billing accounts
          </p>
        </div>
        <Link
          href="/billing/new"
          className="px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors flex items-center gap-1.5"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Invoice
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total Outstanding</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-amber-400">
                {formatCurrency(totalDueCents)}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Collected This Month</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {formatCurrency(paidThisMonthCents)}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Overdue</p>
              <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${overdueCount > 0 ? 'text-red-400' : 'text-arc-text-1'}`}>
                {overdueCount}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Open Exceptions</p>
              <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${openExceptionCount > 0 ? 'text-amber-400' : 'text-arc-text-1'}`}>
                {openExceptionCount}
              </p>
            </div>
          </div>

          {/* Search & Date Filters */}
          <div className="flex flex-wrap items-end gap-4 mb-6">
            {/* Search */}
            <div className="flex-1 min-w-[200px]">
              <label className="block text-xs text-arc-text-3 mb-1">Search</label>
              <div className="relative">
                <svg className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Invoice #, account ID, or amount..."
                  className="w-full bg-arc-bg-3 border border-arc-border-1 rounded-lg pl-9 pr-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
                />
              </div>
            </div>

            {/* Date From */}
            <div>
              <label className="block text-xs text-arc-text-3 mb-1">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            {/* Date To */}
            <div>
              <label className="block text-xs text-arc-text-3 mb-1">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            {/* Clear Filters */}
            {hasFilters && (
              <button
                onClick={() => { setSearch(''); setDateFrom(''); setDateTo(''); }}
                className="px-3 py-2 text-xs font-medium text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                Clear filters
              </button>
            )}
          </div>

          {/* Status Filter Tabs */}
          <div className="flex gap-1 border-b border-arc-border-1 mb-6">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setStatusFilter(tab.key)}
                className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                  statusFilter === tab.key
                    ? 'border-[#b17ce3] text-[#b17ce3]'
                    : 'border-transparent text-arc-text-3 hover:text-arc-text-1'
                }`}
              >
                {tab.label}
                <span className="ml-1.5 text-xs opacity-60">({tab.count})</span>
              </button>
            ))}
          </div>

          {/* Invoice Table */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            {/* Table Header */}
            <div className="hidden lg:grid grid-cols-[1fr_140px_120px_100px_100px_80px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <span>Invoice</span>
              <span>Account</span>
              <span className="text-right">Amount</span>
              <span>Status</span>
              <span>Due</span>
              <span></span>
            </div>

            {filtered.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {filtered.map((inv) => (
                  <Link
                    key={inv.invoice_id}
                    href={`/billing/${inv.invoice_id}`}
                    className="grid grid-cols-1 lg:grid-cols-[1fr_140px_120px_100px_100px_80px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">
                        {inv.invoice_number || 'Draft'}
                      </p>
                      <p className="text-xs text-arc-text-3 mt-0.5">
                        {inv.kind === 'net_terms' ? `Net ${inv.terms_days}` : 'One-off'}
                        {inv.issued_at && (
                          <> &middot; Issued {new Date(inv.issued_at).toLocaleDateString()}</>
                        )}
                      </p>
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {inv.account_id.slice(0, 8)}...
                    </span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 lg:text-right">
                      {formatCurrency(inv.total_cents, inv.currency)}
                    </span>
                    <div>
                      <StatusBadge status={inv.status} isOverdue={inv.is_overdue} />
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {inv.due_at ? new Date(inv.due_at).toLocaleDateString() : '--'}
                    </span>
                    <div className="flex justify-end">
                      <span className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors">
                        View
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-arc-text-3">
                  {hasFilters
                    ? 'No invoices match your filters.'
                    : statusFilter === 'all'
                      ? 'No invoices yet.'
                      : `No ${statusFilter} invoices.`}
                </p>
                {!hasFilters && statusFilter === 'all' && (
                  <Link
                    href="/billing/new"
                    className="mt-3 inline-flex items-center gap-1 text-sm text-[#b17ce3] hover:text-[#9d4edd] transition-colors"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    Create your first invoice
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Result count */}
          {filtered.length > 0 && (
            <p className="mt-3 text-xs text-arc-text-3">
              Showing {filtered.length} of {invoices.length} invoice{invoices.length !== 1 ? 's' : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}
