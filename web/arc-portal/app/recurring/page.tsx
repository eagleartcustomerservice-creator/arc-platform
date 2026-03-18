'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';

interface RecurringScheduleLine {
  line_id: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
}

interface RecurringSchedule {
  schedule_id: string;
  schedule_number: string | null;
  account_id: string;
  currency: string;
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  interval_count: number;
  day_of_month: number | null;
  start_date: string;
  end_date: string | null;
  next_run_date: string;
  status: 'draft' | 'active' | 'paused' | 'completed' | 'canceled';
  auto_send: number;
  notes: string | null;
  lines?: RecurringScheduleLine[];
  created_at: string;
  updated_at: string;
}

type StatusFilter = 'all' | 'draft' | 'active' | 'paused' | 'completed' | 'canceled';

function StatusBadge({ status }: { status: RecurringSchedule['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    active: 'bg-emerald-500/10 text-emerald-400',
    paused: 'bg-amber-500/10 text-amber-400',
    completed: 'bg-blue-500/10 text-blue-400',
    canceled: 'bg-arc-bg-3 text-arc-text-3 line-through',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function RecurringPage() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');

  const { data, isLoading, error } = useApi(
    () => (isAuthenticated ? api.adminRecurring.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const schedules: RecurringSchedule[] = data?.data?.schedules ?? [];

  // KPIs
  const activeSchedules = schedules.filter((s) => s.status === 'active').length;

  const getScheduleTotal = (s: RecurringSchedule) =>
    (s.lines ?? []).reduce((sum, l) => sum + l.quantity * l.unit_price_cents, 0);

  const mrrCents = schedules
    .filter((s) => s.status === 'active')
    .reduce((sum, s) => {
      const total = getScheduleTotal(s);
      if (s.frequency === 'monthly') return sum + total;
      if (s.frequency === 'weekly') return sum + total * 4;
      if (s.frequency === 'quarterly') return sum + Math.round(total / 3);
      if (s.frequency === 'yearly') return sum + Math.round(total / 12);
      return sum;
    }, 0);

  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const nextRunCount = schedules.filter((s) => {
    if (s.status !== 'active' || !s.next_run_date) return false;
    const d = new Date(s.next_run_date);
    return d >= now && d <= thirtyDaysFromNow;
  }).length;

  // Filter
  const filtered = useMemo(() => {
    let result = schedules;
    if (statusFilter !== 'all') {
      result = result.filter((s) => s.status === statusFilter);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter(
        (s) =>
          (s.schedule_number || '').toLowerCase().includes(q) ||
          s.account_id.toLowerCase().includes(q) ||
          s.frequency.toLowerCase().includes(q),
      );
    }
    return result;
  }, [schedules, statusFilter, search]);

  const tabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: schedules.length },
    { key: 'draft', label: 'Draft', count: schedules.filter((s) => s.status === 'draft').length },
    { key: 'active', label: 'Active', count: activeSchedules },
    { key: 'paused', label: 'Paused', count: schedules.filter((s) => s.status === 'paused').length },
    { key: 'completed', label: 'Completed', count: schedules.filter((s) => s.status === 'completed').length },
    { key: 'canceled', label: 'Canceled', count: schedules.filter((s) => s.status === 'canceled').length },
  ];

  const formatCurrency = (cents: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

  const formatFrequency = (freq: string) => {
    const map: Record<string, string> = {
      weekly: 'Weekly',
      monthly: 'Monthly',
      quarterly: 'Quarterly',
      yearly: 'Yearly',
    };
    return map[freq] || freq;
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Recurring Invoices</h1>
          <p className="mt-2 text-arc-text-2">
            Manage recurring billing schedules
          </p>
        </div>
        <Link
          href="/recurring/new"
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          New Schedule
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
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Active Schedules</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {activeSchedules}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Monthly Recurring Revenue</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-amber-400">
                {formatCurrency(mrrCents)}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Next 30-Day Runs</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                {nextRunCount}
              </p>
            </div>
          </div>

          {/* Search */}
          <div className="mb-6">
            <input
              type="text"
              placeholder="Search by schedule number, account, frequency..."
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

          {/* Schedules Table */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            {/* Table Header */}
            <div className="hidden lg:grid grid-cols-[1fr_140px_100px_120px_100px_120px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <span>REC #</span>
              <span>Customer</span>
              <span>Frequency</span>
              <span className="text-right">Amount</span>
              <span>Status</span>
              <span>Next Run</span>
            </div>

            {filtered.length > 0 ? (
              <div className="divide-y divide-arc-border-1">
                {filtered.map((s) => (
                  <Link
                    key={s.schedule_id}
                    href={`/recurring/${s.schedule_id}`}
                    className="grid grid-cols-1 lg:grid-cols-[1fr_140px_100px_120px_100px_120px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">
                        {s.schedule_number || 'Draft'}
                      </p>
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block truncate">
                      {s.account_id.slice(0, 12) + '...'}
                    </span>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {formatFrequency(s.frequency)}
                    </span>
                    <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 lg:text-right">
                      {formatCurrency(getScheduleTotal(s), s.currency)}
                    </span>
                    <div>
                      <StatusBadge status={s.status} />
                    </div>
                    <span className="text-xs text-arc-text-3 hidden lg:block">
                      {s.next_run_date ? new Date(s.next_run_date).toLocaleDateString() : '--'}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <p className="text-sm text-arc-text-3">
                  {statusFilter === 'all' && !search.trim()
                    ? 'No recurring schedules yet.'
                    : search.trim()
                      ? 'No schedules match your search.'
                      : `No ${statusFilter} schedules.`}
                </p>
                {statusFilter === 'all' && !search.trim() && (
                  <Link
                    href="/recurring/new"
                    className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                    </svg>
                    Create Your First Schedule
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Result Count */}
          {filtered.length > 0 && (
            <p className="mt-4 text-xs text-arc-text-3 text-right">
              Showing {filtered.length} of {schedules.length} schedule{schedules.length !== 1 ? 's' : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}
