'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { ExpenseCategory } from '@arc/shared/lib/types';

const PAYMENT_METHODS = [
  { value: '', label: '— None —' },
  { value: 'cash', label: 'Cash' },
  { value: 'check', label: 'Check' },
  { value: 'card', label: 'Card' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'other', label: 'Other' },
];

export default function NewExpensePage() {
  const router = useRouter();
  const { isAuthenticated, actor } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: catData } = useApi(
    () => (isAuthenticated ? api.adminExpenseCategories.list(true) : Promise.resolve(null)),
    [isAuthenticated],
  );
  const categories: ExpenseCategory[] = catData?.data?.categories ?? [];

  const [form, setForm] = useState({
    category_id: '',
    vendor_name: '',
    description: '',
    amount: '',
    expense_date: new Date().toISOString().slice(0, 10),
    payment_method: '',
    receipt_url: '',
    notes: '',
  });

  const set = (key: string, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const handleSubmit = async (submitForApproval: boolean) => {
    setError(null);
    if (!form.category_id || !form.vendor_name || !form.description || !form.amount || !form.expense_date) {
      setError('Please fill in all required fields.');
      return;
    }
    const amountCents = Math.round(parseFloat(form.amount) * 100);
    if (isNaN(amountCents) || amountCents <= 0) {
      setError('Amount must be a positive number.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.adminExpenses.create({
        category_id: form.category_id,
        vendor_name: form.vendor_name,
        description: form.description,
        amount_cents: amountCents,
        expense_date: form.expense_date,
        submitted_by: actor?.actor_person_id ?? 'system',
        payment_method: form.payment_method || undefined,
        receipt_url: form.receipt_url || undefined,
        notes: form.notes || undefined,
      });
      const expenseId = res.data?.expense?.expense_id;
      if (!expenseId) throw new Error('Failed to create expense');
      if (submitForApproval) {
        await api.adminExpenses.submit(expenseId);
      }
      router.push(`/expenses/${expenseId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create expense');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <Link href="/expenses" className="text-arc-text-3 hover:text-arc-text-2 text-sm mb-4 inline-flex items-center gap-1">
          ← Back to Expenses
        </Link>
        <h1 className="text-3xl font-bold text-arc-text-1 mt-2">New Expense</h1>
        <p className="mt-2 text-arc-text-2">Record a new expense for review and approval</p>
      </div>

      <div className="bg-arc-bg-2 rounded-xl border border-arc-bg-3 p-6 space-y-5">
        {error && (
          <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Category */}
        <div>
          <label className="block text-sm font-medium text-arc-text-2 mb-1.5">
            Category <span className="text-red-400">*</span>
          </label>
          <select
            value={form.category_id}
            onChange={(e) => set('category_id', e.target.value)}
            className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#b17ce3]"
          >
            <option value="">Select a category…</option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>{c.name}</option>
            ))}
          </select>
        </div>

        {/* Vendor */}
        <div>
          <label className="block text-sm font-medium text-arc-text-2 mb-1.5">
            Vendor / Payee <span className="text-red-400">*</span>
          </label>
          <input
            type="text"
            value={form.vendor_name}
            onChange={(e) => set('vendor_name', e.target.value)}
            placeholder="e.g. Adobe Inc."
            className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#b17ce3] placeholder:text-arc-text-3"
          />
        </div>

        {/* Description */}
        <div>
          <label className="block text-sm font-medium text-arc-text-2 mb-1.5">
            Description <span className="text-red-400">*</span>
          </label>
          <input
            type="text"
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder="What was this expense for?"
            className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#b17ce3] placeholder:text-arc-text-3"
          />
        </div>

        {/* Amount + Date */}
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-1.5">
              Amount (USD) <span className="text-red-400">*</span>
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={form.amount}
              onChange={(e) => set('amount', e.target.value)}
              placeholder="0.00"
              className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#b17ce3] placeholder:text-arc-text-3"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-1.5">
              Expense Date <span className="text-red-400">*</span>
            </label>
            <input
              type="date"
              value={form.expense_date}
              onChange={(e) => set('expense_date', e.target.value)}
              className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#b17ce3]"
            />
          </div>
        </div>

        {/* Payment Method */}
        <div>
          <label className="block text-sm font-medium text-arc-text-2 mb-1.5">Payment Method</label>
          <select
            value={form.payment_method}
            onChange={(e) => set('payment_method', e.target.value)}
            className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#b17ce3]"
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        {/* Receipt URL */}
        <div>
          <label className="block text-sm font-medium text-arc-text-2 mb-1.5">Receipt URL</label>
          <input
            type="url"
            value={form.receipt_url}
            onChange={(e) => set('receipt_url', e.target.value)}
            placeholder="https://…"
            className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#b17ce3] placeholder:text-arc-text-3"
          />
        </div>

        {/* Notes */}
        <div>
          <label className="block text-sm font-medium text-arc-text-2 mb-1.5">Notes</label>
          <textarea
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            rows={3}
            placeholder="Additional context…"
            className="w-full bg-arc-bg-3 border border-arc-bg-3 rounded-lg px-3 py-2 text-arc-text-1 text-sm focus:outline-none focus:ring-1 focus:ring-[#b17ce3] placeholder:text-arc-text-3 resize-none"
          />
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <button
            onClick={() => handleSubmit(false)}
            disabled={submitting}
            className="flex-1 px-4 py-2 text-sm font-medium text-arc-text-1 bg-arc-bg-3 rounded-lg hover:bg-arc-bg-3/70 transition-colors disabled:opacity-50"
          >
            {submitting ? 'Saving…' : 'Save as Draft'}
          </button>
          <button
            onClick={() => handleSubmit(true)}
            disabled={submitting}
            className="flex-1 px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
          >
            {submitting ? 'Submitting…' : 'Submit for Approval'}
          </button>
        </div>
      </div>
    </div>
  );
}
