'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Vendor } from '@arc/shared/lib/types';

type StatusFilter = 'all' | 'active' | 'inactive';
type SortField = 'name' | 'email' | 'payment_terms' | 'date';
type SortDir = 'asc' | 'desc';

function StatusBadge({ status }: { status: Vendor['status'] }) {
  const styles: Record<string, string> = {
    active: 'bg-emerald-500/10 text-emerald-400',
    inactive: 'bg-arc-bg-3 text-arc-text-3',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[status] || styles.active}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function VendorsPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminVendors.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const vendors: Vendor[] = data?.data?.vendors ?? [];

  // KPIs
  const activeCount = vendors.filter((v) => v.status === 'active').length;
  const inactiveCount = vendors.filter((v) => v.status === 'inactive').length;
  const withEmail = vendors.filter((v) => v.email).length;

  // Filter + Search + Sort
  const filtered = useMemo(() => {
    let result = vendors;
    if (statusFilter !== 'all') {
      result = result.filter((v) => v.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (v) =>
          v.name.toLowerCase().includes(q) ||
          (v.contact_name || '').toLowerCase().includes(q) ||
          (v.email || '').toLowerCase().includes(q) ||
          (v.city || '').toLowerCase().includes(q) ||
          (v.notes || '').toLowerCase().includes(q),
      );
    }
    result = [...result].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'name') {
        cmp = a.name.localeCompare(b.name);
      } else if (sortField === 'email') {
        cmp = (a.email || '').localeCompare(b.email || '');
      } else if (sortField === 'payment_terms') {
        cmp = a.payment_terms_days - b.payment_terms_days;
      } else if (sortField === 'date') {
        cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return result;
  }, [vendors, statusFilter, search, sortField, sortDir]);

  const tabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: vendors.length },
    { key: 'active', label: 'Active', count: activeCount },
    { key: 'inactive', label: 'Inactive', count: inactiveCount },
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
          <h1 className="text-3xl font-bold text-arc-text-1">Vendors</h1>
          <p className="mt-2 text-arc-text-2">
            Manage suppliers and service providers
          </p>
        </div>
        <Link
          href="/vendors/new"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Vendor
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total Vendors</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                {vendors.length}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Active</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {activeCount}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">With Email</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-[#b17ce3]">
                {withEmail}
              </p>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <input
              type="text"
              placeholder="Search by name, contact, email, city..."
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
                <span className="ml-1.5 text-xs opacity-60">({tab.count})</span>
              </button>
            ))}
          </div>

          {/* Vendors Table */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            {/* Table Header */}
            <div className="hidden lg:grid grid-cols-[1fr_160px_180px_100px_100px_100px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <button onClick={() => handleSort('name')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                Name <SortIcon field="name" />
              </button>
              <span>Contact</span>
              <button onClick={() => handleSort('email')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                Email <SortIcon field="email" />
              </button>
              <button onClick={() => handleSort('payment_terms')} className="text-right cursor-pointer hover:text-arc-text-1 transition-colors">
                Terms <SortIcon field="payment_terms" />
              </button>
              <span className="text-left">Status</span>
              <button onClick={() => handleSort('date')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                Created <SortIcon field="date" />
              </button>
            </div>

            {filtered.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {filtered.map((vendor) => (
                  <Link
                    key={vendor.vendor_id}
                    href={`/vendors/${vendor.vendor_id}`}
                    className="grid grid-cols-1 lg:grid-cols-[1fr_160px_180px_100px_100px_100px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">
                        {vendor.name}
                      </p>
                      {vendor.city && (
                        <p className="text-xs text-arc-text-3 mt-0.5 truncate">
                          {[vendor.city, vendor.state_province, vendor.country].filter(Boolean).join(', ')}
                        </p>
                      )}
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {vendor.contact_name || '--'}
                    </span>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {vendor.email || '--'}
                    </span>
                    <span className="text-sm font-mono tabular-nums text-arc-text-1 lg:text-right">
                      {vendor.payment_terms_days}d
                    </span>
                    <div>
                      <StatusBadge status={vendor.status} />
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {new Date(vendor.created_at).toLocaleDateString()}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-arc-text-3">
                  {statusFilter === 'all' && !search.trim()
                    ? 'No vendors yet.'
                    : search.trim()
                      ? 'No vendors match your search.'
                      : `No ${statusFilter} vendors.`}
                </p>
                {statusFilter === 'all' && !search.trim() && (
                  <Link
                    href="/vendors/new"
                    className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    Add Your First Vendor
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Result Count */}
          {filtered.length > 0 && (
            <p className="mt-4 text-xs text-arc-text-3 text-right">
              Showing {filtered.length} of {vendors.length} vendor{vendors.length !== 1 ? 's' : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}
