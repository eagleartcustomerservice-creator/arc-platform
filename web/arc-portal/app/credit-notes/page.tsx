'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { CreditNote } from '@arc/shared/lib/types';

type StatusFilter = 'all' | 'draft' | 'issued' | 'void';
type SortField = 'date' | 'amount' | 'status';
type SortDir = 'asc' | 'desc';

function StatusBadge({ status }: { status: CreditNote['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    issued: 'bg-emerald-500/10 text-emerald-400',
    void: 'bg-arc-bg-3 text-arc-text-3 line-through',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function CreditNotesPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminCreditNotes.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const creditNotes: CreditNote[] = data?.data?.credit_notes ?? [];

  // KPIs
  const now = new Date();
  const issuedThisMonth = creditNotes.filter((cn) => {
    if (cn.status !== 'issued' || !cn.issued_at) return false;
    const d = new Date(cn.issued_at);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;

  const outstandingCreditsCents = creditNotes
    .filter((cn) => cn.status === 'issued')
    .reduce((sum, cn) => sum + cn.total_cents, 0);

  const draftCount = creditNotes.filter((cn) => cn.status === 'draft').length;

  // Filter + Search + Sort
  const filtered = useMemo(() => {
    let result = creditNotes;
    if (statusFilter !== 'all') {
      result = result.filter((cn) => cn.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (cn) =>
          (cn.credit_note_number || '').toLowerCase().includes(q) ||
          cn.account_id.toLowerCase().includes(q) ||
          cn.reason.toLowerCase().includes(q),
      );
    }
    // Sort
    result = [...result].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') {
        cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      } else if (sortField === 'amount') {
        cmp = a.total_cents - b.total_cents;
      } else if (sortField === 'status') {
        cmp = a.status.localeCompare(b.status);
      }
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return result;
  }, [creditNotes, statusFilter, search, sortField, sortDir]);

  const tabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: creditNotes.length },
    { key: 'draft', label: 'Draft', count: draftCount },
    { key: 'issued', label: 'Issued', count: creditNotes.filter((cn) => cn.status === 'issued').length },
    { key: 'void', label: 'Void', count: creditNotes.filter((cn) => cn.status === 'void').length },
  ];

  const formatCurrency = (cents: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('desc');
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
          <h1 className="text-3xl font-bold text-arc-text-1">Credit Notes</h1>
          <p className="mt-2 text-arc-text-2">
            Issue and manage credit adjustments
          </p>
        </div>
        <Link
          href="/credit-notes/new"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Credit Note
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
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Issued This Month</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {issuedThisMonth}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Outstanding Credits</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-amber-400">
                {formatCurrency(outstandingCreditsCents)}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Draft Count</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                {draftCount}
              </p>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <input
              type="text"
              placeholder="Search by CN number, account, reason..."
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

          {/* Credit Notes Table */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            {/* Table Header */}
            <div className="hidden lg:grid grid-cols-[1fr_120px_120px_120px_100px_100px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <span>CN #</span>
              <span>Customer</span>
              <span>Invoice</span>
              <button onClick={() => handleSort('amount')} className="text-right cursor-pointer hover:text-arc-text-1 transition-colors">
                Amount <SortIcon field="amount" />
              </button>
              <button onClick={() => handleSort('status')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                Status <SortIcon field="status" />
              </button>
              <button onClick={() => handleSort('date')} className="text-left cursor-pointer hover:text-arc-text-1 transition-colors">
                Date <SortIcon field="date" />
              </button>
            </div>

            {filtered.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {filtered.map((cn) => (
                  <Link
                    key={cn.credit_note_id}
                    href={`/credit-notes/${cn.credit_note_id}`}
                    className="grid grid-cols-1 lg:grid-cols-[1fr_120px_120px_120px_100px_100px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">
                        {cn.credit_note_number || 'Draft'}
                      </p>
                      {cn.reason && (
                        <p className="text-xs text-arc-text-3 mt-0.5 truncate">
                          {cn.reason}
                        </p>
                      )}
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {cn.account_id.slice(0, 8)}...
                    </span>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {cn.invoice_id ? `${cn.invoice_id.slice(0, 8)}...` : '--'}
                    </span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 lg:text-right">
                      {formatCurrency(cn.total_cents, cn.currency)}
                    </span>
                    <div>
                      <StatusBadge status={cn.status} />
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {new Date(cn.created_at).toLocaleDateString()}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-arc-text-3">
                  {statusFilter === 'all' && !search.trim()
                    ? 'No credit notes yet.'
                    : search.trim()
                      ? 'No credit notes match your search.'
                      : `No ${statusFilter} credit notes.`}
                </p>
                {statusFilter === 'all' && !search.trim() && (
                  <Link
                    href="/credit-notes/new"
                    className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    Create Your First Credit Note
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Result Count */}
          {filtered.length > 0 && (
            <p className="mt-4 text-xs text-arc-text-3 text-right">
              Showing {filtered.length} of {creditNotes.length} credit note{creditNotes.length !== 1 ? 's' : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}
