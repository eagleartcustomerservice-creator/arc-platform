'use client';

import { useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { CreditNote } from '@arc/shared/lib/types';

function StatusBadge({ status }: { status: CreditNote['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    issued: 'bg-emerald-500/10 text-emerald-400',
    void: 'bg-arc-bg-3 text-arc-text-3 line-through',
  };

  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function CreditNoteDetailPage() {
  const params = useParams();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const creditNoteId = params.credit_note_id as string;

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [showVoidForm, setShowVoidForm] = useState(false);

  const { data, isLoading, error, refetch } = useApi(
    () => (isAuthenticated && creditNoteId ? api.adminCreditNotes.get(creditNoteId) : Promise.resolve(null)),
    [isAuthenticated, creditNoteId],
  );

  const creditNote: CreditNote | null = data?.data?.credit_note ?? null;

  const formatCurrency = useCallback((cents: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100),
  []);

  const handleAction = async (action: string, fn: () => Promise<unknown>) => {
    setActionLoading(action);
    setActionMessage(null);
    try {
      await fn();
      setActionMessage({ type: 'success', text: `${action} completed successfully.` });
      refetch();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : `${action} failed` });
    } finally {
      setActionLoading(null);
    }
  };

  const handleIssue = () => handleAction('Issue', () => api.adminCreditNotes.issue(creditNoteId));

  const handleVoid = () => {
    handleAction('Void', () => api.adminCreditNotes.void(creditNoteId, voidReason.trim() || undefined));
    setShowVoidForm(false);
    setVoidReason('');
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/credit-notes" className="hover:text-arc-text-1 transition-colors">
          Credit Notes
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">
          {creditNote?.credit_note_number || 'Credit Note'}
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

      {!isLoading && !authLoading && !error && creditNote && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content -- 2 cols */}
          <div className="lg:col-span-2 space-y-6">
            {/* Credit Note Header */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold text-arc-text-1">
                      {creditNote.credit_note_number || 'Draft Credit Note'}
                    </h1>
                    <StatusBadge status={creditNote.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-arc-text-3">
                    <span>Account: {creditNote.account_id.slice(0, 8)}...</span>
                    {creditNote.invoice_id && (
                      <Link
                        href={`/billing/${creditNote.invoice_id}`}
                        className="text-[#b17ce3] hover:text-[#9d4edd] transition-colors"
                      >
                        Invoice: {creditNote.invoice_id.slice(0, 8)}...
                      </Link>
                    )}
                    <span>{creditNote.currency}</span>
                    {creditNote.issued_at && <span>Issued {new Date(creditNote.issued_at).toLocaleDateString()}</span>}
                    {creditNote.voided_at && <span>Voided {new Date(creditNote.voided_at).toLocaleDateString()}</span>}
                  </div>
                </div>
                <div className="flex items-start gap-4">
                  <div className="text-right">
                    <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total</p>
                    <p className="mt-1 text-3xl font-mono tabular-nums font-bold text-arc-text-1">
                      {formatCurrency(creditNote.total_cents, creditNote.currency)}
                    </p>
                  </div>
                  {creditNote.status === 'draft' && (
                    <Link
                      href={`/credit-notes/${creditNoteId}/edit`}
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

            {/* Reason */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Reason</h2>
              <p className="text-sm text-arc-text-2">{creditNote.reason}</p>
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

              {creditNote.lines && creditNote.lines.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {creditNote.lines.map((line) => (
                    <div
                      key={line.line_id}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_80px_120px_120px] gap-1 sm:gap-4 items-center px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm text-arc-text-1">{line.description}</p>
                      </div>
                      <span className="text-sm text-arc-text-3 sm:text-right">{line.quantity}</span>
                      <span className="text-sm font-mono tabular-nums text-arc-text-3 sm:text-right">
                        {formatCurrency(line.unit_price_cents, creditNote.currency)}
                      </span>
                      <span className="text-sm font-mono tabular-nums font-medium text-arc-text-1 sm:text-right">
                        {formatCurrency(line.amount_cents, creditNote.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-8 text-center text-sm text-arc-text-3">No line items</div>
              )}

              {/* Totals */}
              <div className="border-t border-arc-border-1 px-5 py-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-arc-text-3">Subtotal</span>
                  <span className="font-mono tabular-nums text-arc-text-1">
                    {formatCurrency(creditNote.subtotal_cents, creditNote.currency)}
                  </span>
                </div>
                {creditNote.tax_cents > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-arc-text-3">Tax</span>
                    <span className="font-mono tabular-nums text-arc-text-1">
                      {formatCurrency(creditNote.tax_cents, creditNote.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold pt-2 border-t border-arc-border-1">
                  <span className="text-arc-text-1">Total</span>
                  <span className="font-mono tabular-nums text-arc-text-1">
                    {formatCurrency(creditNote.total_cents, creditNote.currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Sidebar -- 1 col */}
          <div className="space-y-6">
            {/* Actions */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Actions</h3>
              <div className="space-y-3">
                {creditNote.status === 'draft' && (
                  <button
                    onClick={handleIssue}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Issue' ? 'Issuing...' : 'Issue Credit Note'}
                  </button>
                )}

                {creditNote.status === 'issued' && !showVoidForm && (
                  <button
                    onClick={() => setShowVoidForm(true)}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                  >
                    Void Credit Note
                  </button>
                )}

                {showVoidForm && (
                  <div className="space-y-2">
                    <textarea
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Reason for voiding (optional)..."
                      className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 resize-none"
                      rows={3}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handleVoid}
                        disabled={!!actionLoading}
                        className="flex-1 px-3 py-1.5 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                      >
                        {actionLoading === 'Void' ? 'Voiding...' : 'Confirm Void'}
                      </button>
                      <button
                        onClick={() => { setShowVoidForm(false); setVoidReason(''); }}
                        className="px-3 py-1.5 text-sm text-arc-text-3 hover:text-arc-text-1 transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {creditNote.status === 'void' && (
                  <div className="text-sm text-arc-text-3 space-y-1">
                    {creditNote.voided_at && (
                      <p>Voided on {new Date(creditNote.voided_at).toLocaleDateString()}</p>
                    )}
                    {creditNote.voided_reason && (
                      <p className="text-red-400">Reason: {creditNote.voided_reason}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Details */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Credit Note ID</span>
                  <span className="text-xs font-mono text-arc-text-3">{creditNote.credit_note_id.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Account</span>
                  <span className="text-xs font-mono text-arc-text-3">{creditNote.account_id.slice(0, 12)}...</span>
                </div>
                {creditNote.invoice_id && (
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Invoice</span>
                    <Link
                      href={`/billing/${creditNote.invoice_id}`}
                      className="text-xs font-mono text-[#b17ce3] hover:text-[#9d4edd] transition-colors"
                    >
                      {creditNote.invoice_id.slice(0, 12)}...
                    </Link>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Currency</span>
                  <span className="text-arc-text-1">{creditNote.currency}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Created</span>
                  <span className="text-arc-text-1">{new Date(creditNote.created_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Updated</span>
                  <span className="text-arc-text-1">{new Date(creditNote.updated_at).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {!isLoading && !authLoading && !error && !creditNote && (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-arc-text-3">Credit note not found.</p>
          <Link href="/credit-notes" className="text-sm text-[#b17ce3] hover:text-[#9d4edd] mt-2 inline-block">
            Back to Credit Notes
          </Link>
        </div>
      )}
    </div>
  );
}
