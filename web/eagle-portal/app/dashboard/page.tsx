'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Invoice, Estimate } from '@arc/shared/lib/types';
const CAP_ESTIMATE_ADMIN_CREATE = 'cap:estimate.admin.create';

function InvoiceStatusBadge({ status, isOverdue }: { status: Invoice['status']; isOverdue?: boolean }) {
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

function EstimateStatusBadge({ status }: { status: Estimate['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    sent: 'bg-blue-500/10 text-blue-400',
    accepted: 'bg-emerald-500/10 text-emerald-400',
    declined: 'bg-red-500/10 text-red-400',
    expired: 'bg-arc-bg-3 text-arc-text-3',
    invoiced: 'bg-purple-500/10 text-purple-400',
  };

  const label = status.charAt(0).toUpperCase() + status.slice(1);

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {label}
    </span>
  );
}

export default function DashboardPage() {
  const { isAuthenticated, isLoading: authLoading, actor } = useAuth();
  const canCreateEstimate = (actor?.caps ?? []).includes(CAP_ESTIMATE_ADMIN_CREATE);

  const { data: billingData, isLoading: billingLoading, error: billingError } = useApi(
    () => (isAuthenticated ? api.adminBilling.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const { data: estimatesData, isLoading: estimatesLoading, error: estimatesError } = useApi(
    () => (isAuthenticated ? api.adminEstimates.list() : Promise.resolve(null)),
    [isAuthenticated],
  );

  const invoices: Invoice[] = billingData?.data?.invoices ?? [];
  const estimates: Estimate[] = estimatesData?.data?.estimates ?? [];

  const isLoading = billingLoading || estimatesLoading;
  const error = billingError || estimatesError;

  // KPIs
  const revenueMtdCents = invoices
    .filter((inv) => {
      if (inv.status !== 'paid' || !inv.paid_at) return false;
      const paid = new Date(inv.paid_at);
      const now = new Date();
      return paid.getMonth() === now.getMonth() && paid.getFullYear() === now.getFullYear();
    })
    .reduce((sum, inv) => sum + inv.total_cents, 0);

  const outstandingArCents = invoices
    .filter((inv) => inv.status === 'open')
    .reduce((sum, inv) => sum + inv.total_cents, 0);

  const overdueCount = invoices.filter(
    (inv) => inv.status === 'open' && inv.is_overdue,
  ).length;

  const pendingEstimatesCents = estimates
    .filter((est) => est.status === 'sent' || est.status === 'draft')
    .reduce((sum, est) => sum + est.total_cents, 0);

  // Recent items (last 10)
  const recentInvoices = invoices.slice(0, 10);
  const recentEstimates = estimates.slice(0, 10);

  const formatCurrency = (cents: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-arc-text-1">Business Dashboard</h1>
          <p className="mt-2 text-arc-text-2">
            Revenue metrics, recent invoices, and pending estimates at a glance
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/billing/new"
            className="px-4 py-2 text-sm font-medium rounded-lg bg-[#f77f00] text-white hover:bg-[#a06cd0] transition-colors"
          >
            New Invoice
          </Link>
          {canCreateEstimate ? (
            <Link
              href="/estimates/new"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-arc-bg-3 text-arc-text-1 border border-arc-border-1 hover:bg-arc-bg-2 transition-colors"
            >
              New Estimate
            </Link>
          ) : (
            <button
              type="button"
              disabled
              title="You do not have permission to create estimates."
              className="px-4 py-2 text-sm font-medium rounded-lg bg-arc-bg-2 text-arc-text-3 border border-arc-border-1 cursor-not-allowed"
            >
              New Estimate
            </button>
          )}
          <Link
            href="/customers/new"
            className="px-4 py-2 text-sm font-medium rounded-lg bg-arc-bg-3 text-arc-text-1 border border-arc-border-1 hover:bg-arc-bg-2 transition-colors"
          >
            New Customer
          </Link>
        </div>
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
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Revenue MTD</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                {formatCurrency(revenueMtdCents)}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Outstanding AR</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-amber-400">
                {formatCurrency(outstandingArCents)}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Overdue</p>
              <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${overdueCount > 0 ? 'text-red-400' : 'text-arc-text-1'}`}>
                {overdueCount}
              </p>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Pending Estimates</p>
              <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-[#f77f00]">
                {formatCurrency(pendingEstimatesCents)}
              </p>
            </div>
          </div>

          {/* Recent Invoices Table */}
          <div className="mb-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-arc-text-1">Recent Invoices</h2>
              <Link href="/billing" className="text-sm text-[#f77f00] hover:text-[#a06cd0] transition-colors">
                View all
              </Link>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              {/* Table Header */}
              <div className="hidden lg:grid grid-cols-[1fr_120px_100px_120px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
                <span>Invoice</span>
                <span className="text-right">Amount</span>
                <span>Status</span>
                <span>Due Date</span>
              </div>

              {recentInvoices.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {recentInvoices.map((inv) => (
                    <Link
                      key={inv.invoice_id}
                      href={`/billing/${inv.invoice_id}`}
                      className="grid grid-cols-1 lg:grid-cols-[1fr_120px_100px_120px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-arc-text-1 truncate">
                          {inv.invoice_number || 'Draft'}
                        </p>
                      </div>
                      <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 lg:text-right">
                        {formatCurrency(inv.total_cents, inv.currency)}
                      </span>
                      <div>
                        <InvoiceStatusBadge status={inv.status} isOverdue={inv.is_overdue} />
                      </div>
                      <span className="text-xs text-arc-text-3">
                        {inv.due_at ? new Date(inv.due_at).toLocaleDateString() : '--'}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-12 text-center">
                  <p className="text-sm text-arc-text-3">No invoices yet.</p>
                </div>
              )}
            </div>
          </div>

          {/* Recent Estimates Table */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-arc-text-1">Recent Estimates</h2>
              <Link href="/estimates" className="text-sm text-[#f77f00] hover:text-[#a06cd0] transition-colors">
                View all
              </Link>
            </div>
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              {/* Table Header */}
              <div className="hidden lg:grid grid-cols-[1fr_120px_100px_120px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
                <span>Estimate</span>
                <span className="text-right">Amount</span>
                <span>Status</span>
                <span>Valid Until</span>
              </div>

              {recentEstimates.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {recentEstimates.map((est) => (
                    <Link
                      key={est.estimate_id}
                      href={`/estimates/${est.estimate_id}`}
                      className="grid grid-cols-1 lg:grid-cols-[1fr_120px_100px_120px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-arc-text-1 truncate">
                          {est.estimate_number || 'Draft'}
                        </p>
                      </div>
                      <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 lg:text-right">
                        {formatCurrency(est.total_cents, est.currency)}
                      </span>
                      <div>
                        <EstimateStatusBadge status={est.status} />
                      </div>
                      <span className="text-xs text-arc-text-3">
                        {est.valid_until ? new Date(est.valid_until).toLocaleDateString() : '--'}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-12 text-center">
                  <p className="text-sm text-arc-text-3">No estimates yet.</p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
