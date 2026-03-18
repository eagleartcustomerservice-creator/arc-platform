'use client';

import { useState, useEffect, useCallback } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const INVOICE_STATUS: Record<string, { label: string; color: string }> = {
  draft:     { label: 'Draft',     color: 'bg-arc-text-3/20 text-arc-text-2' },
  sent:      { label: 'Sent',      color: 'bg-arc-info/20 text-arc-info' },
  paid:      { label: 'Paid',      color: 'bg-arc-success/20 text-[#2D8A5E]' },
  overdue:   { label: 'Overdue',   color: 'bg-arc-danger/20 text-arc-danger' },
  cancelled: { label: 'Cancelled', color: 'bg-arc-text-3/20 text-arc-text-3' },
};

interface Invoice {
  id: string;
  license_id: string;
  deal_id?: string;
  amount: number;
  currency: string;
  status: string;
  due_date: string;
  paid_at?: string;
  created_at: string;
  description?: string;
}

export default function LicensingInvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  const fetchInvoices = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_token') : null;
      const res = await fetch(`${API_URL}/portal/licensing/invoices?${params}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.ok) setInvoices(data.data || []);
    } catch { /* */ }
    finally { setLoading(false); }
  }, [statusFilter]);

  useEffect(() => { fetchInvoices(); }, [fetchInvoices]);

  const totalOwed = invoices.filter((i) => ['sent', 'overdue'].includes(i.status)).reduce((s, i) => s + i.amount, 0);
  const totalPaid = invoices.filter((i) => i.status === 'paid').reduce((s, i) => s + i.amount, 0);
  const overdueCount = invoices.filter((i) => i.status === 'overdue').length;

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="mb-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-3">Licensing Hub</p>
        <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">Invoices</h1>
        <p className="mt-2 text-base text-arc-text-2">Track licensing payments and billing.</p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Total Invoices</p>
          <p className="text-2xl font-bold text-arc-text-1 font-mono">{invoices.length}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Outstanding</p>
          <p className="text-2xl font-bold text-arc-gold-1 font-mono">${totalOwed.toLocaleString()}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Paid</p>
          <p className="text-2xl font-bold text-[#2D8A5E] font-mono">${totalPaid.toLocaleString()}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Overdue</p>
          <p className="text-2xl font-bold text-arc-danger font-mono">{overdueCount}</p>
        </div>
      </div>

      {/* Status filter */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[{ value: '', label: 'All' }, ...Object.entries(INVOICE_STATUS).map(([v, { label }]) => ({ value: v, label }))].map((f) => (
          <button key={f.value} onClick={() => setStatusFilter(f.value)} className={`px-3 py-1 text-xs rounded-full border transition-colors ${statusFilter === f.value ? 'border-arc-gold-1 text-arc-gold-1 bg-arc-gold-1/10' : 'border-arc-border-1 text-arc-text-3 hover:border-arc-gold-border'}`}>{f.label}</button>
        ))}
      </div>

      {/* Invoice list */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          ))}
        </div>
      ) : invoices.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-sm text-arc-text-2">No invoices found</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-arc-border-1">
                <th className="py-3 pr-4 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Invoice</th>
                <th className="py-3 pr-4 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Amount</th>
                <th className="py-3 pr-4 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Status</th>
                <th className="py-3 pr-4 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Due Date</th>
                <th className="py-3 pr-4 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {invoices.map((inv) => {
                const st = INVOICE_STATUS[inv.status] || { label: inv.status, color: 'bg-arc-bg-3 text-arc-text-2' };
                const isOverdue = inv.status === 'overdue' || (inv.status === 'sent' && new Date(inv.due_date) < new Date());
                return (
                  <tr key={inv.id} className="hover:bg-arc-bg-2/50 transition-colors">
                    <td className="py-3 pr-4">
                      <p className="text-sm font-semibold text-arc-text-1 font-mono">#{inv.id.slice(0, 8)}</p>
                      {inv.description && <p className="text-xs text-arc-text-3 truncate max-w-[200px]">{inv.description}</p>}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="text-sm font-semibold text-arc-text-1 font-mono">${inv.amount.toLocaleString()}</p>
                      <p className="text-[10px] text-arc-text-3">{inv.currency || 'USD'}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full ${st.color}`}>{st.label}</span>
                    </td>
                    <td className="py-3 pr-4">
                      <p className={`text-xs ${isOverdue ? 'text-arc-danger font-semibold' : 'text-arc-text-2'}`}>
                        {inv.due_date ? new Date(inv.due_date).toLocaleDateString() : '—'}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="text-xs text-arc-text-2">
                        {inv.paid_at ? new Date(inv.paid_at).toLocaleDateString() : '—'}
                      </p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
