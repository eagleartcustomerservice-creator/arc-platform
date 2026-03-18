'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { BillingAccountExtended } from '@arc/shared/lib/types';

type StatusFilter = 'all' | 'active' | 'inactive' | 'suspended';

function StatusBadge({ status }: { status: BillingAccountExtended['account_status'] }) {
  const styles: Record<string, string> = {
    active: 'bg-emerald-500/10 text-emerald-400',
    inactive: 'bg-arc-bg-3 text-arc-text-3',
    suspended: 'bg-red-500/10 text-red-400',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[status] || styles.inactive}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

const formatCurrency = (cents: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

export default function CustomersPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminCustomers.list({ q: searchQuery || undefined }) : Promise.resolve(null)),
    [isAuthenticated, searchQuery],
  );

  const accounts: BillingAccountExtended[] = data?.data?.accounts ?? [];

  // KPIs
  const totalCount = accounts.length;
  const activeCount = accounts.filter((a) => a.account_status === 'active').length;
  const inactiveCount = accounts.filter((a) => a.account_status === 'inactive').length;
  const suspendedCount = accounts.filter((a) => a.account_status === 'suspended').length;

  // Filter by status
  const filtered = useMemo(() => {
    if (statusFilter === 'all') return accounts;
    return accounts.filter((a) => a.account_status === statusFilter);
  }, [accounts, statusFilter]);

  const tabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: totalCount },
    { key: 'active', label: 'Active', count: activeCount },
    { key: 'inactive', label: 'Inactive', count: inactiveCount },
    { key: 'suspended', label: 'Suspended', count: suspendedCount },
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Customers</h1>
          <p className="mt-2 text-arc-text-2">
            Manage billing accounts and customer information
          </p>
        </div>
        <Link
          href="/customers/new"
          className="px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors flex items-center gap-1.5"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Customer
        </Link>
      </div>

      {/* Search Bar */}
      <div className="relative mb-6">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <svg className="h-4 w-4 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search by name, email, or phone..."
          className="w-full pl-10 pr-4 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3] transition-colors"
        />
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
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total Customers</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                {totalCount}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Active</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {activeCount}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Inactive</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-3">
                {inactiveCount}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Suspended</p>
              <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${suspendedCount > 0 ? 'text-red-400' : 'text-arc-text-1'}`}>
                {suspendedCount}
              </p>
            </div>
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

          {/* Customer Table */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            {/* Table Header */}
            <div className="hidden lg:grid grid-cols-[1fr_1fr_140px_100px_100px_80px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <span>Name</span>
              <span>Email</span>
              <span>Phone</span>
              <span>Status</span>
              <span>Country</span>
              <span></span>
            </div>

            {filtered.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {filtered.map((account) => (
                  <Link
                    key={account.account_id}
                    href={`/customers/${account.account_id}`}
                    className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_140px_100px_100px_80px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">
                        {account.name}
                      </p>
                    </div>
                    <span className="text-sm text-arc-text-2 truncate">
                      {account.default_email || '--'}
                    </span>
                    <span className="text-sm text-arc-text-3 hidden lg:block truncate">
                      {account.phone || '--'}
                    </span>
                    <div>
                      <StatusBadge status={account.account_status} />
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {account.country || '--'}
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
                  {searchQuery
                    ? 'No customers match your search.'
                    : statusFilter !== 'all'
                      ? `No ${statusFilter} customers.`
                      : 'No customers yet.'}
                </p>
                {!searchQuery && statusFilter === 'all' && (
                  <Link
                    href="/customers/new"
                    className="mt-3 inline-flex items-center gap-1 text-sm text-[#b17ce3] hover:text-[#9d4edd] transition-colors"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    Add your first customer
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Result count */}
          {filtered.length > 0 && (
            <p className="mt-3 text-xs text-arc-text-3">
              Showing {filtered.length} of {totalCount} customer{totalCount !== 1 ? 's' : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}
