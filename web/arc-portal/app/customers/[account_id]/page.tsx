'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { RichTextEditor } from '@arc/shared/components';
import type { BillingAccountExtended, AccountSummary, Invoice, Estimate, CreditNote, CustomerNote } from '@arc/shared/lib/types';

type TabKey = 'overview' | 'invoices' | 'estimates' | 'credit_notes' | 'notes';

function StatusBadge({ status }: { status: BillingAccountExtended['account_status'] }) {
  const styles: Record<string, string> = {
    active: 'bg-emerald-500/10 text-emerald-400',
    inactive: 'bg-arc-bg-3 text-arc-text-3',
    suspended: 'bg-red-500/10 text-red-400',
  };

  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${styles[status] || styles.inactive}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function NoteTypeBadge({ noteType }: { noteType: CustomerNote['note_type'] }) {
  const styles: Record<string, string> = {
    general: 'bg-arc-bg-3 text-arc-text-2',
    billing: 'bg-amber-500/10 text-amber-400',
    support: 'bg-blue-500/10 text-blue-400',
    meeting: 'bg-purple-500/10 text-purple-400',
    internal: 'bg-red-500/10 text-red-400',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${styles[noteType] || styles.general}`}>
      {noteType.charAt(0).toUpperCase() + noteType.slice(1)}
    </span>
  );
}

const formatCurrency = (cents: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

export default function CustomerDetailPage() {
  const params = useParams();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const accountId = params.account_id as string;

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [noteType, setNoteType] = useState<CustomerNote['note_type']>('general');
  const [noteContent, setNoteContent] = useState('');
  const [noteSubmitting, setNoteSubmitting] = useState(false);
  const [noteMessage, setNoteMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Fetch account + summary
  const { data, isLoading, error } = useApi(
    () => (isAuthenticated && accountId ? api.adminCustomers.get(accountId) : Promise.resolve(null)),
    [isAuthenticated, accountId],
  );

  const account: BillingAccountExtended | null = data?.data?.account ?? null;
  const summary: AccountSummary | null = data?.data?.summary ?? null;
  const contacts = data?.data?.contacts ?? [];

  // Tab-specific fetches
  const { data: invoicesData, isLoading: invoicesLoading } = useApi(
    () => (isAuthenticated && accountId && activeTab === 'invoices' ? api.adminBilling.list({ account_id: accountId } as Parameters<typeof api.adminBilling.list>[0]) : Promise.resolve(null)),
    [isAuthenticated, accountId, activeTab],
  );

  const { data: estimatesData, isLoading: estimatesLoading } = useApi(
    () => (isAuthenticated && accountId && activeTab === 'estimates' ? api.adminEstimates.list({ account_id: accountId }) : Promise.resolve(null)),
    [isAuthenticated, accountId, activeTab],
  );

  const { data: creditNotesData, isLoading: creditNotesLoading } = useApi(
    () => (isAuthenticated && accountId && activeTab === 'credit_notes' ? api.adminCreditNotes.list({ account_id: accountId }) : Promise.resolve(null)),
    [isAuthenticated, accountId, activeTab],
  );

  const { data: notesData, isLoading: notesLoading, refetch: refetchNotes } = useApi(
    () => (isAuthenticated && accountId && activeTab === 'notes' ? api.adminCustomers.notes(accountId) : Promise.resolve(null)),
    [isAuthenticated, accountId, activeTab],
  );

  const invoices: Invoice[] = invoicesData?.data?.invoices ?? [];
  const estimates: Estimate[] = estimatesData?.data?.estimates ?? [];
  const creditNotes: CreditNote[] = creditNotesData?.data?.credit_notes ?? [];
  const notes: CustomerNote[] = notesData?.data?.notes ?? [];

  const handleAddNote = async () => {
    if (!noteContent.replace(/<[^>]*>/g, '').trim()) return;
    setNoteSubmitting(true);
    setNoteMessage(null);
    try {
      await api.adminCustomers.addNote(accountId, { note_type: noteType, content: noteContent });
      setNoteMessage({ type: 'success', text: 'Note added successfully.' });
      setNoteContent('');
      setNoteType('general');
      refetchNotes();
    } catch (err: unknown) {
      setNoteMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add note.' });
    } finally {
      setNoteSubmitting(false);
    }
  };

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'invoices', label: 'Invoices' },
    { key: 'estimates', label: 'Estimates' },
    { key: 'credit_notes', label: 'Credit Notes' },
    { key: 'notes', label: 'Notes' },
  ];

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/customers" className="hover:text-arc-text-1 transition-colors">
          Customers
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">
          {account?.name || 'Customer'}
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

      {!isLoading && !authLoading && !error && account && (
        <>
          {/* Header */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 mb-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl font-bold text-arc-text-1">{account.name}</h1>
                  <StatusBadge status={account.account_status} />
                </div>
                <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-arc-text-3">
                  {account.default_email && <span>{account.default_email}</span>}
                  {account.phone && <span>{account.phone}</span>}
                  {account.website && (
                    <a
                      href={account.website.startsWith('http') ? account.website : `https://${account.website}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#b17ce3] hover:text-[#9d4edd] transition-colors"
                    >
                      {account.website}
                    </a>
                  )}
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs font-mono text-arc-text-3">{account.account_id}</p>
              </div>
            </div>
          </div>

          {/* Account Summary KPI Row */}
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-8">
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total Invoiced</p>
                <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-arc-text-1">
                  {formatCurrency(summary.total_invoiced, account.currency)}
                </p>
              </div>
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Total Paid</p>
                <p className="mt-2 text-2xl font-mono tabular-nums font-semibold text-emerald-400">
                  {formatCurrency(summary.total_paid, account.currency)}
                </p>
              </div>
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Outstanding</p>
                <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${summary.total_outstanding > 0 ? 'text-amber-400' : 'text-arc-text-1'}`}>
                  {formatCurrency(summary.total_outstanding, account.currency)}
                </p>
              </div>
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Overdue</p>
                <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${summary.total_overdue > 0 ? 'text-red-400' : 'text-arc-text-1'}`}>
                  {formatCurrency(summary.total_overdue, account.currency)}
                </p>
              </div>
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <p className="text-xs font-medium uppercase tracking-wider text-arc-text-3">Credit Balance</p>
                <p className={`mt-2 text-2xl font-mono tabular-nums font-semibold ${summary.total_credit_balance > 0 ? 'text-[#b17ce3]' : 'text-arc-text-1'}`}>
                  {formatCurrency(summary.total_credit_balance, account.currency)}
                </p>
              </div>
            </div>
          )}

          {/* Tabs */}
          <div className="flex gap-1 border-b border-arc-border-1 mb-6">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-4 py-2 text-sm font-medium transition-colors border-b-2 -mb-px ${
                  activeTab === tab.key
                    ? 'border-[#b17ce3] text-[#b17ce3]'
                    : 'border-transparent text-arc-text-3 hover:text-arc-text-1'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Tab Content */}

          {/* Overview Tab */}
          {activeTab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Address Block */}
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Address</h3>
                <div className="space-y-2 text-sm">
                  {account.address_line1 && (
                    <p className="text-arc-text-1">{account.address_line1}</p>
                  )}
                  {account.address_line2 && (
                    <p className="text-arc-text-1">{account.address_line2}</p>
                  )}
                  {(account.city || account.state_province || account.postal_code) && (
                    <p className="text-arc-text-1">
                      {[account.city, account.state_province, account.postal_code].filter(Boolean).join(', ')}
                    </p>
                  )}
                  {account.country && (
                    <p className="text-arc-text-2">{account.country}</p>
                  )}
                  {!account.address_line1 && !account.city && (
                    <p className="text-arc-text-3">No address on file</p>
                  )}
                </div>
              </div>

              {/* Account Details */}
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Account Details</h3>
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Payment Terms</span>
                    <span className="text-arc-text-1">Net {account.payment_terms_days} days</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Credit Limit</span>
                    <span className="text-arc-text-1">
                      {account.credit_limit_cents != null
                        ? formatCurrency(account.credit_limit_cents, account.currency)
                        : 'No limit'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Tax ID</span>
                    <span className="text-arc-text-1">{account.tax_id || '--'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Currency</span>
                    <span className="text-arc-text-1">{account.currency}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Created</span>
                    <span className="text-arc-text-1">{new Date(account.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              </div>

              {/* Contacts */}
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5 lg:col-span-2">
                <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Contacts</h3>
                {contacts.length > 0 ? (
                  <div className="divide-y divide-arc-border-1">
                    {contacts.map((c) => (
                      <div key={c.contact_id} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                        <div>
                          <p className="text-sm font-medium text-arc-text-1">{c.name}</p>
                          <p className="text-xs text-arc-text-3 mt-0.5">{c.email}</p>
                        </div>
                        <span className="text-xs text-arc-text-3 bg-arc-bg-3 px-2 py-0.5 rounded-full">
                          {c.role}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-arc-text-3">No contacts on file.</p>
                )}
              </div>
            </div>
          )}

          {/* Invoices Tab */}
          {activeTab === 'invoices' && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              {invoicesLoading ? (
                <div className="flex items-center justify-center h-32">
                  <svg className="animate-spin h-6 w-6" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
                    <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                </div>
              ) : (
                <>
                  <div className="hidden lg:grid grid-cols-[1fr_120px_100px_100px_80px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
                    <span>Invoice</span>
                    <span className="text-right">Amount</span>
                    <span>Status</span>
                    <span>Due</span>
                    <span></span>
                  </div>
                  {invoices.length > 0 ? (
                    <div className="divide-y divide-arc-border-1">
                      {invoices.map((inv) => (
                        <Link
                          key={inv.invoice_id}
                          href={`/billing/${inv.invoice_id}`}
                          className="grid grid-cols-1 lg:grid-cols-[1fr_120px_100px_100px_80px] gap-2 lg:gap-4 items-center px-5 py-3 hover:bg-arc-bg-3/40 transition-colors"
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
                            <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                              inv.status === 'paid' ? 'bg-emerald-500/10 text-emerald-400' :
                              inv.status === 'open' ? (inv.is_overdue ? 'bg-red-500/10 text-red-400' : 'bg-amber-500/10 text-amber-400') :
                              inv.status === 'void' ? 'bg-arc-bg-3 text-arc-text-3 line-through' :
                              'bg-arc-bg-3 text-arc-text-3'
                            }`}>
                              {inv.is_overdue && inv.status === 'open' ? 'Overdue' : inv.status.charAt(0).toUpperCase() + inv.status.slice(1)}
                            </span>
                          </div>
                          <span className="text-xs text-arc-text-3 hidden lg:block">
                            {inv.due_at ? new Date(inv.due_at).toLocaleDateString() : '--'}
                          </span>
                          <div className="flex justify-end">
                            <span className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors">View</span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div className="px-5 py-12 text-center">
                      <p className="text-sm text-arc-text-3">No invoices for this customer.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Estimates Tab */}
          {activeTab === 'estimates' && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              {estimatesLoading ? (
                <div className="flex items-center justify-center h-32">
                  <svg className="animate-spin h-6 w-6" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
                    <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                </div>
              ) : (
                <>
                  <div className="hidden lg:grid grid-cols-[1fr_120px_100px_120px_80px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
                    <span>Estimate</span>
                    <span className="text-right">Amount</span>
                    <span>Status</span>
                    <span>Valid Until</span>
                    <span></span>
                  </div>
                  {estimates.length > 0 ? (
                    <div className="divide-y divide-arc-border-1">
                      {estimates.map((est) => (
                        <div
                          key={est.estimate_id}
                          className="grid grid-cols-1 lg:grid-cols-[1fr_120px_100px_120px_80px] gap-2 lg:gap-4 items-center px-5 py-3"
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
                            <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                              est.status === 'accepted' ? 'bg-emerald-500/10 text-emerald-400' :
                              est.status === 'sent' ? 'bg-amber-500/10 text-amber-400' :
                              est.status === 'declined' ? 'bg-red-500/10 text-red-400' :
                              est.status === 'invoiced' ? 'bg-blue-500/10 text-blue-400' :
                              est.status === 'expired' ? 'bg-arc-bg-3 text-arc-text-3 line-through' :
                              'bg-arc-bg-3 text-arc-text-3'
                            }`}>
                              {est.status.charAt(0).toUpperCase() + est.status.slice(1)}
                            </span>
                          </div>
                          <span className="text-xs text-arc-text-3 hidden lg:block">
                            {est.valid_until ? new Date(est.valid_until).toLocaleDateString() : '--'}
                          </span>
                          <div className="flex justify-end">
                            <span className="text-xs text-arc-text-3">
                              {est.estimate_id.slice(0, 8)}...
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="px-5 py-12 text-center">
                      <p className="text-sm text-arc-text-3">No estimates for this customer.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Credit Notes Tab */}
          {activeTab === 'credit_notes' && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              {creditNotesLoading ? (
                <div className="flex items-center justify-center h-32">
                  <svg className="animate-spin h-6 w-6" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
                    <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                </div>
              ) : (
                <>
                  <div className="hidden lg:grid grid-cols-[1fr_120px_100px_1fr_80px] gap-4 px-5 py-3 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
                    <span>Credit Note</span>
                    <span className="text-right">Amount</span>
                    <span>Status</span>
                    <span>Reason</span>
                    <span></span>
                  </div>
                  {creditNotes.length > 0 ? (
                    <div className="divide-y divide-arc-border-1">
                      {creditNotes.map((cn) => (
                        <div
                          key={cn.credit_note_id}
                          className="grid grid-cols-1 lg:grid-cols-[1fr_120px_100px_1fr_80px] gap-2 lg:gap-4 items-center px-5 py-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-arc-text-1 truncate">
                              {cn.credit_note_number || 'Draft'}
                            </p>
                          </div>
                          <span className="text-sm font-semibold font-mono tabular-nums text-arc-text-1 lg:text-right">
                            {formatCurrency(cn.total_cents, cn.currency)}
                          </span>
                          <div>
                            <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${
                              cn.status === 'issued' ? 'bg-emerald-500/10 text-emerald-400' :
                              cn.status === 'void' ? 'bg-arc-bg-3 text-arc-text-3 line-through' :
                              'bg-arc-bg-3 text-arc-text-3'
                            }`}>
                              {cn.status.charAt(0).toUpperCase() + cn.status.slice(1)}
                            </span>
                          </div>
                          <span className="text-sm text-arc-text-3 hidden lg:block truncate">
                            {cn.reason}
                          </span>
                          <div className="flex justify-end">
                            <span className="text-xs text-arc-text-3">
                              {cn.credit_note_id.slice(0, 8)}...
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="px-5 py-12 text-center">
                      <p className="text-sm text-arc-text-3">No credit notes for this customer.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Notes Tab */}
          {activeTab === 'notes' && (
            <div className="space-y-6">
              {/* Add Note Form */}
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
                <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Add Note</h3>

                {noteMessage && (
                  <div className={`px-4 py-3 rounded-lg text-sm mb-4 ${
                    noteMessage.type === 'success'
                      ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                      : 'bg-red-500/10 border border-red-500/30 text-red-400'
                  }`}>
                    {noteMessage.text}
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-arc-text-3 mb-1">Note Type</label>
                    <select
                      value={noteType}
                      onChange={(e) => setNoteType(e.target.value as CustomerNote['note_type'])}
                      className="w-full sm:w-48 px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 focus:outline-none focus:border-[#b17ce3] transition-colors"
                    >
                      <option value="general">General</option>
                      <option value="billing">Billing</option>
                      <option value="support">Support</option>
                      <option value="meeting">Meeting</option>
                      <option value="internal">Internal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-arc-text-3 mb-1">Content</label>
                    <RichTextEditor
                      value={noteContent}
                      onChange={setNoteContent}
                      placeholder="Write a note..."
                      minHeight="100px"
                      maxHeight="200px"
                      toolbar={['bold', 'italic', 'underline', 'bulletList', 'orderedList', 'link']}
                    />
                  </div>
                  <button
                    onClick={handleAddNote}
                    disabled={!noteContent.replace(/<[^>]*>/g, '').trim() || noteSubmitting}
                    className="px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {noteSubmitting ? 'Saving...' : 'Add Note'}
                  </button>
                </div>
              </div>

              {/* Notes List */}
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
                {notesLoading ? (
                  <div className="flex items-center justify-center h-32">
                    <svg className="animate-spin h-6 w-6" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
                      <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                  </div>
                ) : notes.length > 0 ? (
                  <div className="divide-y divide-arc-border-1">
                    {notes.map((note) => (
                      <div key={note.note_id} className="px-5 py-4">
                        <div className="flex items-center gap-3 mb-2">
                          <NoteTypeBadge noteType={note.note_type} />
                          <span className="text-xs text-arc-text-3">
                            {new Date(note.created_at).toLocaleString()}
                          </span>
                          <span className="text-xs text-arc-text-3">
                            by {note.created_by.slice(0, 8)}...
                          </span>
                        </div>
                        <div className="prose-arc text-sm text-arc-text-1" dangerouslySetInnerHTML={{ __html: note.content }} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-5 py-12 text-center">
                    <p className="text-sm text-arc-text-3">No notes for this customer.</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {!isLoading && !authLoading && !error && !account && (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-arc-text-3">Customer not found.</p>
          <Link href="/customers" className="text-sm text-[#b17ce3] hover:text-[#9d4edd] mt-2 inline-block">
            Back to Customers
          </Link>
        </div>
      )}
    </div>
  );
}
