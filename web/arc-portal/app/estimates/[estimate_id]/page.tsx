'use client';

import { useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { EmailComposeDialog } from '@arc/shared/components';
import type { Estimate } from '@arc/shared/lib/types';

function StatusBadge({ status }: { status: Estimate['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    sent: 'bg-blue-500/10 text-blue-400',
    accepted: 'bg-emerald-500/10 text-emerald-400',
    declined: 'bg-red-500/10 text-red-400',
    expired: 'bg-arc-bg-3 text-arc-text-3',
    invoiced: 'bg-purple-500/10 text-purple-400',
  };

  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function EstimateDetailPage() {
  const params = useParams();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const estimateId = params.estimate_id as string;

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showEmailCompose, setShowEmailCompose] = useState(false);

  const { data, isLoading, error, refetch } = useApi(
    () => (isAuthenticated && estimateId ? api.adminEstimates.get(estimateId) : Promise.resolve(null)),
    [isAuthenticated, estimateId],
  );

  const estimate: Estimate | null = data?.data?.estimate ?? null;
  const account = (data?.data as any)?.account ?? null;
  const contacts: { contact_id: string; email: string; name: string; role: string }[] = (data?.data as any)?.contacts ?? [];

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

  const handleSend = () => handleAction('Send', () => api.adminEstimates.send(estimateId));
  const handleAccept = () => handleAction('Accept', () => api.adminEstimates.accept(estimateId));
  const handleDecline = () => handleAction('Decline', () => api.adminEstimates.decline(estimateId));
  const handleConvert = () => handleAction('Convert', () => api.adminEstimates.convert(estimateId));

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/estimates" className="hover:text-arc-text-1 transition-colors">
          Estimates
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">
          {estimate?.estimate_number || 'Estimate'}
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

      {!isLoading && !authLoading && !error && estimate && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content -- 2 cols */}
          <div className="lg:col-span-2 space-y-6">
            {/* Estimate Header */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold text-arc-text-1">
                      {estimate.estimate_number || 'Draft Estimate'}
                    </h1>
                    <StatusBadge status={estimate.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-arc-text-3">
                    <span>Account: {estimate.account_id.slice(0, 8)}...</span>
                    <span>Currency: {estimate.currency}</span>
                    <span>Created {new Date(estimate.created_at).toLocaleDateString()}</span>
                    {estimate.valid_until && <span>Valid until {new Date(estimate.valid_until).toLocaleDateString()}</span>}
                    {estimate.accepted_at && <span>Accepted {new Date(estimate.accepted_at).toLocaleDateString()}</span>}
                    {estimate.declined_at && <span>Declined {new Date(estimate.declined_at).toLocaleDateString()}</span>}
                    {estimate.expired_at && <span>Expired {new Date(estimate.expired_at).toLocaleDateString()}</span>}
                  </div>
                  {estimate.declined_reason && (
                    <p className="mt-2 text-sm text-red-400">Decline reason: {estimate.declined_reason}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total</p>
                  <p className="mt-1 text-3xl font-mono tabular-nums font-bold text-arc-text-1">
                    {formatCurrency(estimate.total_cents, estimate.currency)}
                  </p>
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

              {estimate.lines && estimate.lines.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {estimate.lines.map((line) => (
                    <div
                      key={line.line_id}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_80px_120px_120px] gap-1 sm:gap-4 items-center px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm text-arc-text-1">{line.description}</p>
                        {line.sku && <p className="text-xs text-arc-text-3 mt-0.5">SKU: {line.sku}</p>}
                      </div>
                      <span className="text-sm text-arc-text-3 sm:text-right">{line.quantity}</span>
                      <span className="text-sm font-mono tabular-nums text-arc-text-3 sm:text-right">
                        {formatCurrency(line.unit_price_cents, estimate.currency)}
                      </span>
                      <span className="text-sm font-mono tabular-nums font-medium text-arc-text-1 sm:text-right">
                        {formatCurrency(line.amount_cents, estimate.currency)}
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
                    {formatCurrency(estimate.subtotal_cents, estimate.currency)}
                  </span>
                </div>
                {estimate.tax_cents > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-arc-text-3">Tax</span>
                    <span className="font-mono tabular-nums text-arc-text-1">
                      {formatCurrency(estimate.tax_cents, estimate.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold pt-2 border-t border-arc-border-1">
                  <span className="text-arc-text-1">Total</span>
                  <span className="font-mono tabular-nums text-arc-text-1">
                    {formatCurrency(estimate.total_cents, estimate.currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Notes & Terms */}
            {(estimate.notes || estimate.terms_text) && (
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
                {estimate.notes && (
                  <div>
                    <h3 className="text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-2">Notes</h3>
                    <div className="prose-arc text-sm text-arc-text-2" dangerouslySetInnerHTML={{ __html: estimate.notes }} />
                  </div>
                )}
                {estimate.terms_text && (
                  <div>
                    <h3 className="text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-2">Terms</h3>
                    <div className="prose-arc text-sm text-arc-text-2" dangerouslySetInnerHTML={{ __html: estimate.terms_text }} />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sidebar -- 1 col */}
          <div className="space-y-6">
            {/* Actions */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Actions</h3>
              <div className="space-y-3">
                {estimate.status === 'draft' && (
                  <button
                    onClick={handleSend}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Send' ? 'Sending...' : 'Send Estimate'}
                  </button>
                )}

                {estimate.status === 'sent' && (
                  <>
                    <button
                      onClick={handleAccept}
                      disabled={!!actionLoading}
                      className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-emerald-500 rounded-lg hover:bg-emerald-600 transition-colors disabled:opacity-50"
                    >
                      {actionLoading === 'Accept' ? 'Accepting...' : 'Accept'}
                    </button>
                    <button
                      onClick={handleDecline}
                      disabled={!!actionLoading}
                      className="w-full px-4 py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                    >
                      {actionLoading === 'Decline' ? 'Declining...' : 'Decline'}
                    </button>
                  </>
                )}

                {estimate.status === 'accepted' && (
                  <button
                    onClick={handleConvert}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Convert' ? 'Converting...' : 'Convert to Invoice'}
                  </button>
                )}

                {estimate.status === 'invoiced' && estimate.converted_invoice_id && (
                  <Link
                    href={`/billing/${estimate.converted_invoice_id}`}
                    className="block w-full px-4 py-2 text-sm font-medium text-center text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors"
                  >
                    View Converted Invoice
                  </Link>
                )}

                {(estimate.status === 'draft' || estimate.status === 'sent' || estimate.status === 'accepted') && (
                  <button
                    onClick={() => setShowEmailCompose(true)}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-arc-gold-1 rounded-lg hover:bg-arc-gold-2 transition-colors disabled:opacity-50"
                  >
                    Compose Email
                  </button>
                )}
              </div>
            </div>

            {/* Estimate Metadata */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Estimate ID</span>
                  <span className="text-xs font-mono text-arc-text-3">{estimate.estimate_id.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Account</span>
                  <span className="text-xs font-mono text-arc-text-3">{estimate.account_id.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Currency</span>
                  <span className="text-arc-text-1">{estimate.currency}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Created</span>
                  <span className="text-arc-text-1">{new Date(estimate.created_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Updated</span>
                  <span className="text-arc-text-1">{new Date(estimate.updated_at).toLocaleDateString()}</span>
                </div>
                {estimate.valid_until && (
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Valid Until</span>
                    <span className="text-arc-text-1">{new Date(estimate.valid_until).toLocaleDateString()}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Email Compose Dialog */}
      {estimate && (
        <EmailComposeDialog
          open={showEmailCompose}
          onClose={() => setShowEmailCompose(false)}
          onSend={async (data) => {
            await api.adminEstimates.sendEmail(estimateId, data);
          }}
          contacts={contacts.map((c) => ({
            email: c.email,
            name: c.name,
            role: c.role,
          }))}
          defaultTo={account?.default_email || ''}
          defaultSubject={`Estimate ${estimate.estimate_number || 'Draft'} — ${formatCurrency(estimate.total_cents, estimate.currency)}`}
          entityLabel={`Estimate ${estimate.estimate_number || estimateId.slice(0, 8)}`}
        />
      )}

      {!isLoading && !authLoading && !error && !estimate && (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-arc-text-3">Estimate not found.</p>
          <Link href="/estimates" className="text-sm text-[#b17ce3] hover:text-[#9d4edd] mt-2 inline-block">
            Back to Estimates
          </Link>
        </div>
      )}
    </div>
  );
}
