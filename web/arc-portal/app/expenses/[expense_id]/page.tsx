'use client';

import { useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { ExpenseWithCategory } from '@arc/shared/lib/types';

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    submitted: 'bg-blue-500/10 text-blue-400',
    approved: 'bg-emerald-500/10 text-emerald-400',
    paid: 'bg-violet-500/10 text-violet-400',
    rejected: 'bg-red-500/10 text-red-400',
    void: 'bg-arc-bg-3 text-arc-text-3',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-sm font-medium rounded-full ${map[status] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function formatCents(cents: number, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

const TIMELINE_STEPS = ['draft', 'submitted', 'approved', 'paid'] as const;

function TimelineStep({ label, active, done, date }: { label: string; active: boolean; done: boolean; date?: string | null }) {
  return (
    <div className="flex flex-col items-center gap-1 flex-1">
      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border-2 ${
        done ? 'bg-[#b17ce3] border-[#b17ce3] text-white' :
        active ? 'border-[#b17ce3] text-[#b17ce3] bg-arc-bg-2' :
        'border-arc-bg-3 text-arc-text-3 bg-arc-bg-2'
      }`}>
        {done ? '✓' : label.charAt(0).toUpperCase()}
      </div>
      <span className={`text-xs ${active || done ? 'text-arc-text-1 font-medium' : 'text-arc-text-3'}`}>{label}</span>
      {date && <span className="text-xs text-arc-text-3">{date.slice(0, 10)}</span>}
    </div>
  );
}

export default function ExpenseDetailPage() {
  const { expense_id } = useParams<{ expense_id: string }>();
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [acting, setActing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const { data, isLoading, error, refetch } = useApi(
    () => (isAuthenticated && expense_id ? api.adminExpenses.get(expense_id) : Promise.resolve(null)),
    [isAuthenticated, expense_id],
  );

  const expense: ExpenseWithCategory | null = data?.data?.expense ?? null;

  const act = async (fn: () => Promise<unknown>) => {
    setActing(true);
    setActionError(null);
    try {
      await fn();
      refetch();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setActing(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) return;
    await act(() => api.adminExpenses.reject(expense_id, rejectReason));
    setShowRejectModal(false);
    setRejectReason('');
  };

  if (isLoading) return <div className="flex items-center justify-center min-h-[60vh]"><div className="text-arc-text-3">Loading…</div></div>;
  if (error || !expense) return <div className="flex items-center justify-center min-h-[60vh]"><div className="text-red-400">Expense not found</div></div>;

  const timelineStep = TIMELINE_STEPS.indexOf(expense.status as typeof TIMELINE_STEPS[number]);
  const currentStep = expense.status === 'paid' ? 4 : timelineStep;

  const Field = ({ label, value }: { label: string; value: string | null | undefined }) => (
    <div>
      <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-1">{label}</p>
      <p className="text-arc-text-1">{value ?? '—'}</p>
    </div>
  );

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Back + Header */}
      <Link href="/expenses" className="text-arc-text-3 hover:text-arc-text-2 text-sm mb-4 inline-flex items-center gap-1">
        ← Back to Expenses
      </Link>
      <div className="flex items-start justify-between mt-2 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold text-arc-text-1">{expense.vendor_name}</h1>
            <StatusBadge status={expense.status} />
          </div>
          {expense.expense_number && (
            <p className="mt-1 text-arc-text-3 font-mono text-sm">{expense.expense_number}</p>
          )}
          <p className="mt-1 text-2xl font-semibold text-arc-text-1">
            {formatCents(expense.amount_cents, expense.currency)}
          </p>
        </div>
      </div>

      {actionError && (
        <div className="mb-4 bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-red-400 text-sm">
          {actionError}
        </div>
      )}

      {/* Timeline */}
      {!['rejected', 'void'].includes(expense.status) && (
        <div className="bg-arc-bg-2 rounded-xl border border-arc-bg-3 p-6 mb-6">
          <div className="flex items-center">
            {TIMELINE_STEPS.map((step, i) => (
              <div key={step} className="flex-1 flex items-center">
                <TimelineStep
                  label={step}
                  done={currentStep > i}
                  active={currentStep === i}
                  date={
                    step === 'submitted' ? expense.submitted_at :
                    step === 'approved' ? expense.approved_at :
                    step === 'paid' ? expense.paid_at : null
                  }
                />
                {i < TIMELINE_STEPS.length - 1 && (
                  <div className={`h-0.5 flex-1 mx-2 ${currentStep > i ? 'bg-[#b17ce3]' : 'bg-arc-bg-3'}`} />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Details */}
        <div className="md:col-span-2 bg-arc-bg-2 rounded-xl border border-arc-bg-3 p-6">
          <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Details</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Category" value={expense.category.name} />
            <Field label="Expense Date" value={expense.expense_date} />
            <Field label="Payment Method" value={expense.payment_method} />
            <Field label="Currency" value={expense.currency.toUpperCase()} />
            <div className="col-span-2">
              <Field label="Description" value={expense.description} />
            </div>
            {expense.notes && (
              <div className="col-span-2">
                <Field label="Notes" value={expense.notes} />
              </div>
            )}
            {expense.receipt_url && (
              <div className="col-span-2">
                <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-1">Receipt</p>
                <a href={expense.receipt_url} target="_blank" rel="noopener noreferrer" className="text-[#b17ce3] hover:underline text-sm">
                  View Receipt →
                </a>
              </div>
            )}
          </div>
          {expense.status === 'rejected' && expense.rejected_reason && (
            <div className="mt-4 bg-red-500/10 border border-red-500/20 rounded-lg p-4">
              <p className="text-xs text-red-400 uppercase tracking-wider mb-1">Rejection Reason</p>
              <p className="text-red-300 text-sm">{expense.rejected_reason}</p>
            </div>
          )}
          {expense.status === 'void' && expense.voided_reason && (
            <div className="mt-4 bg-arc-bg-3/50 border border-arc-bg-3 rounded-lg p-4">
              <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-1">Void Reason</p>
              <p className="text-arc-text-2 text-sm">{expense.voided_reason}</p>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="bg-arc-bg-2 rounded-xl border border-arc-bg-3 p-6 space-y-3 self-start">
          <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Actions</h2>
          {expense.status === 'draft' && (
            <>
              <button
                onClick={() => act(() => api.adminExpenses.submit(expense_id))}
                disabled={acting}
                className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
              >
                Submit for Approval
              </button>
              <Link href={`/expenses/${expense_id}/edit`} className="block w-full px-4 py-2 text-sm font-medium text-center text-arc-text-1 bg-arc-bg-3 rounded-lg hover:bg-arc-bg-3/70 transition-colors">
                Edit
              </Link>
              <button
                onClick={() => {
                  const reason = prompt('Void reason:');
                  if (reason) act(() => api.adminExpenses.void(expense_id, reason));
                }}
                disabled={acting}
                className="w-full px-4 py-2 text-sm font-medium text-red-400 bg-red-500/10 rounded-lg hover:bg-red-500/20 transition-colors disabled:opacity-50"
              >
                Void
              </button>
            </>
          )}
          {expense.status === 'submitted' && (
            <>
              <button
                onClick={() => act(() => api.adminExpenses.approve(expense_id))}
                disabled={acting}
                className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
              >
                Approve
              </button>
              <button
                onClick={() => setShowRejectModal(true)}
                disabled={acting}
                className="w-full px-4 py-2 text-sm font-medium text-red-400 bg-red-500/10 rounded-lg hover:bg-red-500/20 transition-colors disabled:opacity-50"
              >
                Reject
              </button>
              <button
                onClick={() => {
                  const reason = prompt('Void reason:');
                  if (reason) act(() => api.adminExpenses.void(expense_id, reason));
                }}
                disabled={acting}
                className="w-full px-4 py-2 text-sm font-medium text-arc-text-2 bg-arc-bg-3 rounded-lg hover:bg-arc-bg-3/70 transition-colors disabled:opacity-50"
              >
                Void
              </button>
            </>
          )}
          {expense.status === 'approved' && (
            <>
              <button
                onClick={() => act(() => api.adminExpenses.pay(expense_id))}
                disabled={acting}
                className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-violet-600 rounded-lg hover:bg-violet-700 transition-colors disabled:opacity-50"
              >
                Mark as Paid
              </button>
              <button
                onClick={() => {
                  const reason = prompt('Void reason:');
                  if (reason) act(() => api.adminExpenses.void(expense_id, reason));
                }}
                disabled={acting}
                className="w-full px-4 py-2 text-sm font-medium text-arc-text-2 bg-arc-bg-3 rounded-lg hover:bg-arc-bg-3/70 transition-colors disabled:opacity-50"
              >
                Void
              </button>
            </>
          )}
          {['paid', 'rejected', 'void'].includes(expense.status) && (
            <p className="text-sm text-arc-text-3 text-center py-2">No actions available</p>
          )}
          {expense.status === 'rejected' && (
            <button
              onClick={() => {
                const reason = prompt('Void reason:');
                if (reason) act(() => api.adminExpenses.void(expense_id, reason));
              }}
              disabled={acting}
              className="w-full px-4 py-2 text-sm font-medium text-red-400 bg-red-500/10 rounded-lg hover:bg-red-500/20 transition-colors disabled:opacity-50"
            >
              Void
            </button>
          )}
        </div>
      </div>

      {/* Reject Modal */}
      {showRejectModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-arc-bg-2 rounded-xl border border-arc-bg-3 p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold text-arc-text-1 mb-4">Reject Expense</h3>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Provide a reason for rejection…"
              rows={4}
              className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-red-500 placeholder:text-arc-text-3 resize-none mb-4"
            />
            <div className="flex gap-3">
              <button
                onClick={() => { setShowRejectModal(false); setRejectReason(''); }}
                className="flex-1 px-4 py-2 text-sm font-medium text-arc-text-1 bg-arc-bg-3 rounded-lg hover:bg-arc-bg-3/70 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleReject}
                disabled={!rejectReason.trim() || acting}
                className="flex-1 px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                Reject Expense
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
