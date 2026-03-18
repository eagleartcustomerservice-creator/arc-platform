'use client';

import { useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';

interface RecurringInvoiceLogEntry {
  log_id: string;
  schedule_id: string;
  invoice_id: string;
  period_start: string;
  period_end: string;
  generated_at: string;
}

interface RecurringScheduleLine {
  line_id: string;
  schedule_id: string;
  sku: string | null;
  description: string;
  quantity: number;
  unit_price_cents: number;
  tax_rate_id: string | null;
  metadata_json: string | null;
  sort_order: number;
}

interface RecurringScheduleLocal {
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
  lines: RecurringScheduleLine[];
  created_at: string;
  updated_at: string;
}

function StatusBadge({ status }: { status: RecurringScheduleLocal['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    active: 'bg-emerald-500/10 text-emerald-400',
    paused: 'bg-amber-500/10 text-amber-400',
    completed: 'bg-blue-500/10 text-blue-400',
    canceled: 'bg-arc-bg-3 text-arc-text-3 line-through',
  };

  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function RecurringScheduleDetailPage() {
  const params = useParams();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const scheduleId = params.schedule_id as string;

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data, isLoading, error, refetch } = useApi(
    () => {
      if (!isAuthenticated || !scheduleId) return Promise.resolve(null);
      return api.adminRecurring.get(scheduleId);
    },
    [isAuthenticated, scheduleId],
  );

  const { data: historyData } = useApi(
    () => {
      if (!isAuthenticated || !scheduleId) return Promise.resolve(null);
      return api.adminRecurring.history(scheduleId);
    },
    [isAuthenticated, scheduleId],
  );

  const history: RecurringInvoiceLogEntry[] = (historyData?.data?.history as RecurringInvoiceLogEntry[]) ?? [];

  const schedule: RecurringScheduleLocal | null = (data?.data?.schedule as RecurringScheduleLocal) ?? null;

  const formatCurrency = useCallback((cents: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100),
  []);

  const formatFrequency = (freq: string) => {
    const map: Record<string, string> = { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };
    return map[freq] || freq;
  };

  const handleAction = async (action: string) => {
    setActionLoading(action);
    setActionMessage(null);
    try {
      const actionMap: Record<string, () => Promise<unknown>> = {
        activate: () => api.adminRecurring.activate(scheduleId),
        pause: () => api.adminRecurring.pause(scheduleId),
        resume: () => api.adminRecurring.resume(scheduleId),
        cancel: () => api.adminRecurring.cancel(scheduleId),
        generate: () => api.adminRecurring.generate(scheduleId),
      };
      const fn = actionMap[action.toLowerCase()];
      if (fn) await fn();
      setActionMessage({ type: 'success', text: `${action} completed successfully.` });
      refetch();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : `${action} failed` });
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/recurring" className="hover:text-arc-text-1 transition-colors">
          Recurring Invoices
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">
          {schedule?.schedule_number || 'Schedule'}
        </span>
      </nav>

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

      {/* Action Messages */}
      {actionMessage && (
        <div className={`px-4 py-3 rounded-lg text-sm mb-6 ${
          actionMessage.type === 'success'
            ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
            : 'bg-red-500/10 border border-red-500/30 text-red-400'
        }`}>
          {actionMessage.text}
        </div>
      )}

      {!isLoading && !authLoading && !error && schedule && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content -- 2 cols */}
          <div className="lg:col-span-2 space-y-6">
            {/* Schedule Header */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold text-arc-text-1">
                      {schedule.schedule_number || 'Draft Schedule'}
                    </h1>
                    <StatusBadge status={schedule.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-arc-text-3">
                    <span>{schedule.account_id.slice(0, 12) + '...'}</span>
                    <span>{formatFrequency(schedule.frequency)}</span>
                    {schedule.day_of_month && <span>Day {schedule.day_of_month}</span>}
                    <span>{schedule.auto_send ? 'Auto-send on' : 'Manual'}</span>
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="text-right">
                    <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Amount</p>
                    <p className="mt-1 text-3xl font-mono tabular-nums font-bold text-arc-text-1">
                      {formatCurrency(schedule.lines.reduce((sum, l) => sum + l.quantity * l.unit_price_cents, 0), schedule.currency)}
                    </p>
                  </div>
                  {schedule.status === 'draft' && (
                    <Link
                      href={`/recurring/${scheduleId}/edit`}
                      className="px-4 py-2 text-sm font-medium text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors flex items-center gap-1.5"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                      Edit
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {/* Line Items */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1">
                <h2 className="text-sm font-semibold text-arc-text-1">Line Items</h2>
              </div>

              <div className="hidden sm:grid grid-cols-[1fr_80px_120px_120px] gap-4 px-5 py-2 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
                <span>Description</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Unit Price</span>
                <span className="text-right">Amount</span>
              </div>

              {schedule.lines && schedule.lines.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {schedule.lines.map((line) => (
                    <div
                      key={line.line_id}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_80px_120px_120px] gap-1 sm:gap-4 items-center px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm text-arc-text-1">{line.description}</p>
                      </div>
                      <span className="text-sm text-arc-text-3 sm:text-right">{line.quantity}</span>
                      <span className="text-sm font-mono tabular-nums text-arc-text-3 sm:text-right">
                        {formatCurrency(line.unit_price_cents, schedule.currency)}
                      </span>
                      <span className="text-sm font-mono tabular-nums font-medium text-arc-text-1 sm:text-right">
                        {formatCurrency(line.quantity * line.unit_price_cents, schedule.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-8 text-center text-sm text-arc-text-3">No line items</div>
              )}

              {/* Total */}
              <div className="border-t border-arc-border-1 px-5 py-4">
                <div className="flex justify-between text-sm font-semibold">
                  <span className="text-arc-text-1">Total</span>
                  <span className="font-mono tabular-nums text-arc-text-1">
                    {formatCurrency(schedule.lines.reduce((sum, l) => sum + l.quantity * l.unit_price_cents, 0), schedule.currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Invoice History */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-arc-text-1">Invoice History</h2>
                <span className="text-xs text-arc-text-3">{history.length} generation{history.length !== 1 ? 's' : ''}</span>
              </div>

              {history.length > 0 ? (
                <>
                  <div className="hidden sm:grid grid-cols-[1fr_120px_120px_120px] gap-4 px-5 py-2 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
                    <span>Invoice</span>
                    <span>Period Start</span>
                    <span>Period End</span>
                    <span>Generated</span>
                  </div>
                  <div className="divide-y divide-arc-border-1">
                    {history.map((entry) => (
                      <Link
                        key={entry.log_id}
                        href={`/billing/${entry.invoice_id}`}
                        className="grid grid-cols-1 sm:grid-cols-[1fr_120px_120px_120px] gap-1 sm:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
                      >
                        <span className="text-sm font-medium text-[#b17ce3] truncate">
                          {entry.invoice_id.slice(0, 12)}...
                        </span>
                        <span className="text-xs text-arc-text-3">
                          {new Date(entry.period_start).toLocaleDateString()}
                        </span>
                        <span className="text-xs text-arc-text-3">
                          {new Date(entry.period_end).toLocaleDateString()}
                        </span>
                        <span className="text-xs text-arc-text-3">
                          {new Date(entry.generated_at).toLocaleDateString()}
                        </span>
                      </Link>
                    ))}
                  </div>
                </>
              ) : (
                <div className="px-5 py-8 text-center text-sm text-arc-text-3">
                  No invoices generated yet
                </div>
              )}
            </div>
          </div>

          {/* Sidebar -- 1 col */}
          <div className="space-y-6">
            {/* Actions */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Actions</h3>
              <div className="space-y-3">
                {schedule.status === 'draft' && (
                  <button
                    onClick={() => handleAction('Activate')}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Activate' ? 'Activating...' : 'Activate Schedule'}
                  </button>
                )}

                {schedule.status === 'active' && (
                  <>
                    <button
                      onClick={() => handleAction('Pause')}
                      disabled={!!actionLoading}
                      className="w-full px-4 py-2 text-sm font-medium text-amber-400 border border-amber-500/30 rounded-lg hover:bg-amber-500/10 transition-colors disabled:opacity-50"
                    >
                      {actionLoading === 'Pause' ? 'Pausing...' : 'Pause Schedule'}
                    </button>
                    <button
                      onClick={() => handleAction('Generate')}
                      disabled={!!actionLoading}
                      className="w-full px-4 py-2 text-sm font-medium text-arc-text-1 border border-arc-border-1 rounded-lg hover:bg-arc-bg-3 transition-colors disabled:opacity-50"
                    >
                      {actionLoading === 'Generate' ? 'Generating...' : 'Generate Now'}
                    </button>
                  </>
                )}

                {schedule.status === 'paused' && (
                  <button
                    onClick={() => handleAction('Resume')}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Resume' ? 'Resuming...' : 'Resume Schedule'}
                  </button>
                )}

                {(schedule.status === 'draft' || schedule.status === 'active' || schedule.status === 'paused') && (
                  <button
                    onClick={() => handleAction('Cancel')}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Cancel' ? 'Canceling...' : 'Cancel Schedule'}
                  </button>
                )}
              </div>
            </div>

            {/* Notes */}
            {schedule.notes && (
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-arc-text-1 mb-2">Notes</h3>
                <p className="text-sm text-arc-text-3 whitespace-pre-wrap">{schedule.notes}</p>
              </div>
            )}

            {/* Details */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Schedule ID</span>
                  <span className="text-xs font-mono text-arc-text-3">{schedule.schedule_id.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Frequency</span>
                  <span className="text-arc-text-1">{formatFrequency(schedule.frequency)}</span>
                </div>
                {schedule.day_of_month && (
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Day of Month</span>
                    <span className="text-arc-text-1">{schedule.day_of_month}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Currency</span>
                  <span className="text-arc-text-1">{schedule.currency}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Start Date</span>
                  <span className="text-arc-text-1">{new Date(schedule.start_date).toLocaleDateString()}</span>
                </div>
                {schedule.end_date && (
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">End Date</span>
                    <span className="text-arc-text-1">{new Date(schedule.end_date).toLocaleDateString()}</span>
                  </div>
                )}
                {schedule.next_run_date && (
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Next Run</span>
                    <span className="text-arc-text-1">{new Date(schedule.next_run_date).toLocaleDateString()}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Auto-send</span>
                  <span className="text-arc-text-1">{schedule.auto_send ? 'Yes' : 'No'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Created</span>
                  <span className="text-arc-text-1">{new Date(schedule.created_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Updated</span>
                  <span className="text-arc-text-1">{new Date(schedule.updated_at).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {!isLoading && !authLoading && !error && !schedule && (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-arc-text-3">Schedule not found.</p>
          <Link href="/recurring" className="text-sm text-[#b17ce3] hover:text-[#9d4edd] mt-2 inline-block">
            Back to Recurring Invoices
          </Link>
        </div>
      )}
    </div>
  );
}
