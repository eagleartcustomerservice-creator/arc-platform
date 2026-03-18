'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Estimate } from '@arc/shared/lib/types';

type StatusFilter = 'all' | 'draft' | 'sent' | 'accepted' | 'declined' | 'expired' | 'invoiced';

function StatusBadge({ status }: { status: Estimate['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    sent: 'bg-blue-500/10 text-blue-400',
    accepted: 'bg-emerald-500/10 text-emerald-400',
    declined: 'bg-red-500/10 text-red-400',
    expired: 'bg-arc-bg-3 text-arc-text-3',
    invoiced: 'bg-purple-500/10 text-purple-400',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function EstimatesPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminEstimates.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const estimates: Estimate[] = data?.data?.estimates ?? [];

  // KPIs
  const totalPending = estimates.filter((e) => e.status === 'sent').length;

  const acceptedThisMonth = estimates.filter((e) => {
    if (e.status !== 'accepted' || !e.accepted_at) return false;
    const accepted = new Date(e.accepted_at);
    const now = new Date();
    return accepted.getMonth() === now.getMonth() && accepted.getFullYear() === now.getFullYear();
  }).length;

  const sentEstimates = estimates.filter((e) => e.status !== 'draft');
  const acceptedEstimates = estimates.filter((e) => e.status === 'accepted' || e.status === 'invoiced');
  const conversionRate = sentEstimates.length > 0
    ? Math.round((acceptedEstimates.length / sentEstimates.length) * 100)
    : 0;

  const avgValueCents = estimates.length > 0
    ? Math.round(estimates.reduce((sum, e) => sum + e.total_cents, 0) / estimates.length)
    : 0;

  // Filter by status + search + date range
  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return estimates.filter((est) => {
      // Status filter
      if (statusFilter !== 'all' && est.status !== statusFilter) return false;

      // Search filter — matches estimate number, account id, amount
      if (q) {
        const numberMatch = est.estimate_number?.toLowerCase().includes(q);
        const accountMatch = est.account_id.toLowerCase().includes(q);
        const amountStr = (est.total_cents / 100).toFixed(2);
        const amountMatch = amountStr.includes(q);
        if (!numberMatch && !accountMatch && !amountMatch) return false;
      }

      // Date range filter — based on created_at
      if (dateFrom) {
        const estDate = est.created_at.slice(0, 10);
        if (estDate < dateFrom) return false;
      }
      if (dateTo) {
        const estDate = est.created_at.slice(0, 10);
        if (estDate > dateTo) return false;
      }

      return true;
    });
  }, [estimates, statusFilter, search, dateFrom, dateTo]);

  const tabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: estimates.length },
    { key: 'draft', label: 'Draft', count: estimates.filter((e) => e.status === 'draft').length },
    { key: 'sent', label: 'Sent', count: estimates.filter((e) => e.status === 'sent').length },
    { key: 'accepted', label: 'Accepted', count: estimates.filter((e) => e.status === 'accepted').length },
    { key: 'declined', label: 'Declined', count: estimates.filter((e) => e.status === 'declined').length },
    { key: 'expired', label: 'Expired', count: estimates.filter((e) => e.status === 'expired').length },
    { key: 'invoiced', label: 'Invoiced', count: estimates.filter((e) => e.status === 'invoiced').length },
  ];

  const formatCurrency = (cents: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

  const hasFilters = search || dateFrom || dateTo;

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Estimates</h1>
          <p className="mt-2 text-arc-text-2">
            Create and manage quotes for customers
          </p>
        </div>
        <Link
          href="/estimates/new"
          className="px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors flex items-center gap-1.5"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Estimate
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
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total Pending</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-blue-400">
                {totalPending}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Accepted This Month</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {acceptedThisMonth}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Conversion Rate</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-[#b17ce3]">
                {conversionRate}%
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Avg Value</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-amber-400">
                {formatCurrency(avgValueCents)}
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
                  placeholder="Estimate #, account ID, or amount..."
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

          {/* Estimates Table */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            {/* Table Header */}
            <div className="hidden lg:grid grid-cols-[1fr_140px_120px_100px_120px_80px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <span>EST #</span>
              <span>Customer</span>
              <span className="text-right">Amount</span>
              <span>Status</span>
              <span>Valid Until</span>
              <span></span>
            </div>

            {filtered.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {filtered.map((est) => (
                  <Link
                    key={est.estimate_id}
                    href={`/estimates/${est.estimate_id}`}
                    className="grid grid-cols-1 lg:grid-cols-[1fr_140px_120px_100px_120px_80px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">
                        {est.estimate_number || 'Draft'}
                      </p>
                      <p className="text-xs text-arc-text-3 mt-0.5">
                        Created {new Date(est.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {est.account_id.slice(0, 8)}...
                    </span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 lg:text-right">
                      {formatCurrency(est.total_cents, est.currency)}
                    </span>
                    <div>
                      <StatusBadge status={est.status} />
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {est.valid_until ? new Date(est.valid_until).toLocaleDateString() : '--'}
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
                    ? 'No estimates match your filters.'
                    : statusFilter === 'all'
                      ? 'No estimates yet.'
                      : `No ${statusFilter} estimates.`}
                </p>
                {!hasFilters && statusFilter === 'all' && (
                  <Link
                    href="/estimates/new"
                    className="mt-3 inline-flex items-center gap-1 text-sm text-[#b17ce3] hover:text-[#9d4edd] transition-colors"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    Create your first estimate
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Result count */}
          {filtered.length > 0 && (
            <p className="mt-3 text-xs text-arc-text-3">
              Showing {filtered.length} of {estimates.length} estimate{estimates.length !== 1 ? 's' : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}
