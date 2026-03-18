'use client';

import { useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { EmailComposeDialog } from '@arc/shared/components';
import type { Invoice } from '@arc/shared/lib/types';

function StatusBadge({ status, isOverdue }: { status: Invoice['status']; isOverdue?: boolean }) {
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
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {label}
    </span>
  );
}

export default function InvoiceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const invoiceId = params.invoice_id as string;

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [showVoidForm, setShowVoidForm] = useState(false);
  const [showEmailCompose, setShowEmailCompose] = useState(false);

  const { data, isLoading, error, refetch } = useApi(
    () => (isAuthenticated && invoiceId ? api.adminBilling.get(invoiceId) : Promise.resolve(null)),
    [isAuthenticated, invoiceId],
  );

  const { data: emailsData, refetch: refetchEmails } = useApi(
    () => (isAuthenticated && invoiceId ? api.adminBilling.emails(invoiceId) : Promise.resolve(null)),
    [isAuthenticated, invoiceId],
  );

  const invoice: Invoice | null = data?.data?.invoice ?? null;
  const account = data?.data?.account ?? null;
  const contacts = data?.data?.contacts ?? [];
  const emails = emailsData?.data?.emails ?? [];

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
      refetchEmails();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : `${action} failed` });
    } finally {
      setActionLoading(null);
    }
  };

  const handleIssue = () => handleAction('Issue', () => api.adminBilling.issue(invoiceId));

  const handleVoid = () => {
    if (!voidReason.trim()) return;
    handleAction('Void', () => api.adminBilling.void(invoiceId, voidReason.trim()));
    setShowVoidForm(false);
    setVoidReason('');
  };

  const handleResend = (template: string) =>
    handleAction('Resend', () => api.adminBilling.resendEmail(invoiceId, template));

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/billing" className="hover:text-arc-text-1 transition-colors">
          Billing &amp; Invoices
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">
          {invoice?.invoice_number || 'Invoice'}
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

      {!isLoading && !authLoading && !error && invoice && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content — 2 cols */}
          <div className="lg:col-span-2 space-y-6">
            {/* Overdue Warning */}
            {invoice.is_overdue && invoice.status === 'open' && (
              <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 flex items-center gap-2">
                <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                This invoice is overdue.
                {invoice.due_at && <> Payment was due {new Date(invoice.due_at).toLocaleDateString()}.</>}
              </div>
            )}

            {/* Invoice Header */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold text-arc-text-1">
                      {invoice.invoice_number || 'Draft Invoice'}
                    </h1>
                    <StatusBadge status={invoice.status} isOverdue={invoice.is_overdue} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-arc-text-3">
                    <span>{invoice.kind === 'net_terms' ? `Net ${invoice.terms_days} days` : 'One-off'}</span>
                    {invoice.issued_at && <span>Issued {new Date(invoice.issued_at).toLocaleDateString()}</span>}
                    {invoice.due_at && <span>Due {new Date(invoice.due_at).toLocaleDateString()}</span>}
                    {invoice.paid_at && <span>Paid {new Date(invoice.paid_at).toLocaleDateString()}</span>}
                    {invoice.voided_at && <span>Voided {new Date(invoice.voided_at).toLocaleDateString()}</span>}
                  </div>
                  {invoice.voided_reason && (
                    <p className="mt-2 text-sm text-red-400">Void reason: {invoice.voided_reason}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total</p>
                  <p className="mt-1 text-3xl font-mono tabular-nums font-bold text-arc-text-1">
                    {formatCurrency(invoice.total_cents, invoice.currency)}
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

              {invoice.lines && invoice.lines.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {invoice.lines.map((line) => (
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
                        {formatCurrency(line.unit_price_cents, invoice.currency)}
                      </span>
                      <span className="text-sm font-mono tabular-nums font-medium text-arc-text-1 sm:text-right">
                        {formatCurrency(line.amount_cents, invoice.currency)}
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
                    {formatCurrency(invoice.subtotal_cents, invoice.currency)}
                  </span>
                </div>
                {invoice.tax_cents > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-arc-text-3">Tax</span>
                    <span className="font-mono tabular-nums text-arc-text-1">
                      {formatCurrency(invoice.tax_cents, invoice.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold pt-2 border-t border-arc-border-1">
                  <span className="text-arc-text-1">Total</span>
                  <span className="font-mono tabular-nums text-arc-text-1">
                    {formatCurrency(invoice.total_cents, invoice.currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Communication History */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1">
                <h2 className="text-sm font-semibold text-arc-text-1">Communication History</h2>
              </div>
              {emails.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {emails.map((email) => (
                    <div key={email.email_id} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <p className="text-sm text-arc-text-1">{email.template.replace(/_/g, ' ')}</p>
                        <p className="text-xs text-arc-text-3 mt-0.5">
                          To: {email.recipient} &middot; {new Date(email.created_at).toLocaleString()}
                        </p>
                      </div>
                      <span className={`text-xs font-medium ${
                        email.status === 'sent' ? 'text-emerald-400' :
                        email.status === 'failed' ? 'text-red-400' :
                        'text-arc-text-3'
                      }`}>
                        {email.status}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-8 text-center text-sm text-arc-text-3">
                  No emails sent yet.
                </div>
              )}
            </div>
          </div>

          {/* Sidebar — 1 col */}
          <div className="space-y-6">
            {/* Admin Actions */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Actions</h3>
              <div className="space-y-3">
                {invoice.status === 'draft' && (
                  <button
                    onClick={handleIssue}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Issue' ? 'Issuing...' : 'Issue Invoice'}
                  </button>
                )}

                {invoice.status === 'open' && !showVoidForm && (
                  <button
                    onClick={() => setShowVoidForm(true)}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                  >
                    Void Invoice
                  </button>
                )}

                {showVoidForm && (
                  <div className="space-y-2">
                    <textarea
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Reason for voiding..."
                      className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 resize-none"
                      rows={3}
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={handleVoid}
                        disabled={!voidReason.trim() || !!actionLoading}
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

                {(invoice.status === 'open' || invoice.status === 'paid') && (
                  <>
                    <button
                      onClick={() => setShowEmailCompose(true)}
                      disabled={!!actionLoading}
                      className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-arc-gold-1 rounded-lg hover:bg-arc-gold-2 transition-colors disabled:opacity-50"
                    >
                      Compose Email
                    </button>
                    <button
                      onClick={() => handleResend('invoice_ready')}
                      disabled={!!actionLoading}
                      className="w-full px-4 py-2 text-sm font-medium text-arc-text-2 border border-arc-border-1 rounded-lg hover:bg-arc-bg-3 transition-colors disabled:opacity-50"
                    >
                      {actionLoading === 'Resend' ? 'Sending...' : 'Resend Template'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Account Info */}
            {account && (
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Billing Account</h3>
                <div className="space-y-2 text-sm">
                  <div>
                    <span className="text-arc-text-3">Name: </span>
                    <span className="text-arc-text-1">{account.name}</span>
                  </div>
                  <div>
                    <span className="text-arc-text-3">Email: </span>
                    <span className="text-arc-text-1">{account.default_email}</span>
                  </div>
                  <div>
                    <span className="text-arc-text-3">ID: </span>
                    <span className="text-xs font-mono text-arc-text-3">{account.account_id}</span>
                  </div>
                </div>

                {contacts.length > 0 && (
                  <>
                    <h4 className="text-xs font-semibold text-arc-text-3 uppercase tracking-wider mt-4 mb-2">Contacts</h4>
                    <div className="space-y-1.5">
                      {contacts.map((c) => (
                        <div key={c.contact_id} className="text-sm">
                          <span className="text-arc-text-1">{c.name}</span>
                          <span className="text-arc-text-3"> ({c.role})</span>
                          <p className="text-xs text-arc-text-3">{c.email}</p>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Invoice Metadata */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Invoice ID</span>
                  <span className="text-xs font-mono text-arc-text-3">{invoice.invoice_id.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Currency</span>
                  <span className="text-arc-text-1">{invoice.currency}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Created</span>
                  <span className="text-arc-text-1">{new Date(invoice.created_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Updated</span>
                  <span className="text-arc-text-1">{new Date(invoice.updated_at).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Email Compose Dialog */}
      {invoice && (
        <EmailComposeDialog
          open={showEmailCompose}
          onClose={() => setShowEmailCompose(false)}
          onSend={async (data) => {
            await api.adminBilling.sendEmail(invoiceId, data);
            refetchEmails();
          }}
          contacts={contacts.map((c: { contact_id: string; email: string; name: string; role: string }) => ({
            email: c.email,
            name: c.name,
            role: c.role,
          }))}
          defaultTo={account?.default_email || ''}
          defaultSubject={`Invoice ${invoice.invoice_number || 'Draft'} — ${formatCurrency(invoice.total_cents, invoice.currency)}`}
          entityLabel={`Invoice ${invoice.invoice_number || invoiceId.slice(0, 8)}`}
        />
      )}

      {!isLoading && !authLoading && !error && !invoice && (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-arc-text-3">Invoice not found.</p>
          <Link href="/billing" className="text-sm text-[#b17ce3] hover:text-[#9d4edd] mt-2 inline-block">
            Back to Invoices
          </Link>
        </div>
      )}
    </div>
  );
}
