'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';

interface TaxRate {
  tax_rate_id: string;
  name: string;
  rate_bps: number;
  country: string | null;
  region: string | null;
  description: string | null;
  is_active: boolean | number;
  created_at: string;
  updated_at: string;
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
      active
        ? 'bg-emerald-500/10 text-emerald-400'
        : 'bg-arc-bg-3 text-arc-text-3'
    }`}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

export default function TaxRatesPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminTaxRates.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const taxRates: TaxRate[] = data?.data?.tax_rates ?? [];

  // KPIs
  const activeRates = taxRates.filter((tr) => tr.is_active).length;
  const regionsCovered = new Set(
    taxRates.filter((tr) => tr.is_active).map((tr) => tr.region || tr.country),
  ).size;

  // Filter
  const filtered = taxRates.filter((tr) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'active') return tr.is_active;
    return !tr.is_active;
  });

  const tabs: { key: 'all' | 'active' | 'inactive'; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: taxRates.length },
    { key: 'active', label: 'Active', count: activeRates },
    { key: 'inactive', label: 'Inactive', count: taxRates.length - activeRates },
  ];

  const formatRate = (bps: number) => `${(bps / 100).toFixed(2)}%`;

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Tax Rates</h1>
          <p className="mt-2 text-arc-text-2">
            Manage tax rates for invoices and billing
          </p>
        </div>
        <Link
          href="/tax-rates/new"
          className="px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
        >
          New Tax Rate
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Active Rates</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {activeRates}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Regions Covered</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                {regionsCovered}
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

          {/* Tax Rates Table */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            {/* Table Header */}
            <div className="hidden lg:grid grid-cols-[1fr_100px_120px_120px_100px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <span>Name</span>
              <span className="text-right">Rate %</span>
              <span>Country</span>
              <span>Region</span>
              <span>Status</span>
            </div>

            {filtered.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {filtered.map((tr) => (
                  <Link
                    key={tr.tax_rate_id}
                    href={`/tax-rates/${tr.tax_rate_id}`}
                    className="grid grid-cols-1 lg:grid-cols-[1fr_100px_120px_120px_100px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">
                        {tr.name}
                      </p>
                      {tr.description && (
                        <p className="text-xs text-arc-text-3 mt-0.5 truncate">
                          {tr.description}
                        </p>
                      )}
                    </div>
                    <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 lg:text-right">
                      {formatRate(tr.rate_bps)}
                    </span>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {tr.country}
                    </span>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {tr.region || '--'}
                    </span>
                    <div>
                      <StatusBadge active={!!tr.is_active} />
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-arc-text-3">
                  {statusFilter === 'all'
                    ? 'No tax rates yet.'
                    : `No ${statusFilter} tax rates.`}
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
