/**
 * Invoices — licensing fee invoices and payment status
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';

interface Invoice {
  invoice_id: string;
  deal_title: string;
  amount_cents: number;
  currency: string;
  status: string;
  due_date: string;
  paid_at: string | null;
}

function demoInvoices(): Invoice[] {
  return [
    { invoice_id: 'inv_001', deal_title: 'Artsy Platform Editorial License', amount_cents: 950000, currency: 'USD', status: 'PAID', due_date: '2026-01-15', paid_at: '2026-01-12' },
    { invoice_id: 'inv_002', deal_title: 'White Cube Gallery Merch Rights', amount_cents: 412500, currency: 'USD', status: 'PAID', due_date: '2026-02-01', paid_at: '2026-01-30' },
    { invoice_id: 'inv_003', deal_title: 'David Zwirner Print Subscription', amount_cents: 775000, currency: 'USD', status: 'PAID', due_date: '2026-02-15', paid_at: '2026-02-14' },
    { invoice_id: 'inv_004', deal_title: 'Guggenheim Annual License Renewal', amount_cents: 687500, currency: 'USD', status: 'DUE', due_date: '2026-03-15', paid_at: null },
    { invoice_id: 'inv_005', deal_title: "Christie's Digital Archive License", amount_cents: 1050000, currency: 'USD', status: 'PENDING', due_date: '2026-04-01', paid_at: null },
  ];
}

const STATUS_STYLES: Record<string, string> = {
  PAID: 'bg-arc-success/10 text-arc-success',
  DUE: 'bg-arc-warning/10 text-arc-warning',
  PENDING: 'bg-arc-text-3/10 text-arc-text-3',
  OVERDUE: 'bg-arc-danger/10 text-arc-danger',
};

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    request('/arc/licensing/invoices')
      .then((res) => setInvoices((res as { invoices: Invoice[] }).invoices || []))
      .catch(() => setInvoices(demoInvoices()))
      .finally(() => setLoading(false));
  }, []);

  const totalPaid = invoices.filter((i) => i.status === 'PAID').reduce((sum, i) => sum + i.amount_cents, 0);
  const totalOutstanding = invoices.filter((i) => i.status !== 'PAID').reduce((sum, i) => sum + i.amount_cents, 0);

  return (
    <div className="p-10">
      <div className="mb-8">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Invoices</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Licensing Invoices</h1>
        <p className="text-sm text-arc-text-2 mt-2 max-w-xl">
          View and manage licensing fee invoices, payment status, and billing history.
        </p>
      </div>

      {!loading && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5">
            <div className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-1">Total Invoices</div>
            <div className="text-2xl font-bold text-arc-text-1">{invoices.length}</div>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5">
            <div className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-1">Paid</div>
            <div className="text-2xl font-bold text-arc-success">${(totalPaid / 100).toLocaleString()}</div>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5">
            <div className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-1">Outstanding</div>
            <div className="text-2xl font-bold text-arc-warning">${(totalOutstanding / 100).toLocaleString()}</div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-16 bg-arc-bg-3 rounded-[var(--arc-radius-small)]" />
          ))}
        </div>
      ) : (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] overflow-hidden">
          {invoices.map((inv) => (
            <div key={inv.invoice_id} className="px-5 py-4 border-b border-arc-border-1 last:border-0 flex items-center gap-4">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-arc-text-1 truncate">{inv.deal_title}</div>
                <div className="text-xs text-arc-text-3 mt-0.5">Due {new Date(inv.due_date).toLocaleDateString()}{inv.paid_at ? ` \u00b7 Paid ${new Date(inv.paid_at).toLocaleDateString()}` : ''}</div>
              </div>
              <div className="text-sm font-semibold text-arc-text-1 tabular-nums">${(inv.amount_cents / 100).toLocaleString()}</div>
              <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-[var(--arc-radius-pill)] ${STATUS_STYLES[inv.status] || 'bg-arc-bg-3 text-arc-text-2'}`}>
                {inv.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
