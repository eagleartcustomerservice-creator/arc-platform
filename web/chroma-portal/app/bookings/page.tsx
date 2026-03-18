/**
 * Bookings List — Ops view of all bookings
 *
 * Shows KPI cards, status filter tabs, and a sortable table of all
 * bookings across customers. Operators can click through to detail.
 */

'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useApi } from '@arc/shared/hooks/useApi';
import { api, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STATUSES = ['All', 'confirmed', 'intake_complete', 'in_progress', 'completed', 'cancelled', 'no_show'] as const;

const STATUS_LABELS: Record<string, string> = {
  All: 'All',
  confirmed: 'Confirmed',
  intake_complete: 'Intake Done',
  in_progress: 'In Progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No Show',
};

function BookingStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    confirmed: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    intake_complete: 'bg-[#00b4d8]/10 text-[#00b4d8] border-[#00b4d8]/25',
    in_progress: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    completed: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    cancelled: 'text-arc-danger bg-arc-danger-dim border-arc-danger/25',
    no_show: 'text-arc-text-3 bg-arc-bg-3 border-arc-border-1',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.confirmed}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

const PAGE_SIZE = 20;

export default function BookingsListPage() {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [page, setPage] = useState(1);

  const { data: bookings, isLoading, error } = useApi(
    () => api.chroma.listBookings({ limit: 200 }),
    [],
  );

  const items = bookings?.bookings ?? [];

  const filtered = useMemo(() => {
    if (statusFilter === 'All') return items;
    return items.filter((b: any) => b.status === statusFilter);
  }, [items, statusFilter]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page],
  );

  // KPI counts
  const kpi = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const b of items) counts[b.status] = (counts[b.status] || 0) + 1;
    return {
      total: items.length,
      confirmed: counts['confirmed'] || 0,
      inProgress: (counts['in_progress'] || 0) + (counts['intake_complete'] || 0),
      completed: counts['completed'] || 0,
    };
  }, [items]);

  return (
    <div className="space-y-[var(--arc-section-gap)]">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
            Bookings
          </h1>
          <p className="text-sm text-arc-text-3 mt-0.5">Manage all capture session bookings</p>
        </div>
        <span className="text-xs text-arc-text-3 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-pill)] px-3 py-1">
          {items.length} total
        </span>
      </header>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Total', value: kpi.total, color: 'text-arc-text-1' },
          { label: 'Confirmed', value: kpi.confirmed, color: 'text-arc-info' },
          { label: 'In Progress', value: kpi.inProgress, color: 'text-arc-warning' },
          { label: 'Completed', value: kpi.completed, color: 'text-arc-success' },
        ].map((card) => (
          <div key={card.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-xs text-arc-text-3">{card.label}</p>
            <p className={`text-2xl font-semibold mt-1 ${card.color}`}>{card.value}</p>
          </div>
        ))}
      </div>

      {/* Status tabs */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => { setStatusFilter(s); setPage(1); }}
            className={`shrink-0 px-3 py-1.5 rounded-[var(--arc-radius-button)] text-xs font-medium transition-colors border ${
              statusFilter === s
                ? 'bg-[#00b4d8] text-white border-[#00b4d8]'
                : 'bg-arc-bg-2 text-arc-text-2 border-arc-border-1 hover:border-arc-border-2'
            }`}
          >
            {STATUS_LABELS[s]}
          </button>
        ))}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {typeof error === 'string' ? error : 'Failed to load bookings'}
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <svg className="animate-spin h-6 w-6 text-arc-text-3" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
          </svg>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 text-sm text-arc-text-3">
          No bookings found{statusFilter !== 'All' ? ` with status "${STATUS_LABELS[statusFilter]}"` : ''}.
        </div>
      ) : (
        <>
          {/* Table header */}
          <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-arc-border-1 bg-arc-bg-1 rounded-t-[var(--arc-radius-card)] text-xs text-arc-text-3 font-medium uppercase tracking-wide">
            <span>Booking</span>
            <span>Date &amp; Time</span>
            <span>Status</span>
            <span>Amount</span>
            <span className="w-8" />
          </div>

          {/* Rows */}
          <div className="divide-y divide-arc-border-1 border border-arc-border-1 rounded-b-[var(--arc-radius-card)] sm:rounded-t-none rounded-[var(--arc-radius-card)] sm:border-t-0 overflow-hidden">
            {paginated.map((booking: any) => (
              <button
                key={booking.booking_id}
                onClick={() => router.push(`/bookings/${booking.booking_id}`)}
                className="w-full text-left grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 sm:gap-4 px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
              >
                <div>
                  <p className="text-sm font-medium text-arc-text-1">
                    {booking.service?.name || 'Capture Session'}
                  </p>
                  <p className="text-xs text-arc-text-3 font-mono">
                    BK-{booking.booking_id.slice(-8).toUpperCase()}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-arc-text-2">{formatDate(booking.slot_start)}</p>
                  <p className="text-xs text-arc-text-3">{formatTime(booking.slot_start)}</p>
                </div>
                <div className="flex items-center">
                  <BookingStatusBadge status={booking.status} />
                </div>
                <div>
                  <p className="text-sm text-arc-text-1 font-medium">
                    ${(booking.price_cents / 100).toFixed(2)}
                  </p>
                  <p className="text-xs text-arc-text-3">{(booking.currency || 'usd').toUpperCase()}</p>
                </div>
                <div className="flex items-center text-arc-text-3">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                  </svg>
                </div>
              </button>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1.5 text-xs rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs text-arc-text-3">
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1.5 text-xs rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
