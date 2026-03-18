'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';

interface LineItem {
  description: string;
  quantity: number;
  unit_price_cents: number;
}

export default function NewCreditNotePage() {
  const router = useRouter();

  const [accountId, setAccountId] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<LineItem[]>([
    { description: '', quantity: 1, unit_price_cents: 0 },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addLine = () => {
    setLines([...lines, { description: '', quantity: 1, unit_price_cents: 0 }]);
  };

  const removeLine = (index: number) => {
    if (lines.length <= 1) return;
    setLines(lines.filter((_, i) => i !== index));
  };

  const updateLine = (index: number, field: keyof LineItem, value: string | number) => {
    const updated = [...lines];
    if (field === 'description') {
      updated[index] = { ...updated[index], description: value as string };
    } else if (field === 'quantity') {
      updated[index] = { ...updated[index], quantity: Number(value) || 0 };
    } else if (field === 'unit_price_cents') {
      updated[index] = { ...updated[index], unit_price_cents: Math.round(Number(value) * 100) };
    }
    setLines(updated);
  };

  const subtotalCents = lines.reduce(
    (sum, line) => sum + line.quantity * line.unit_price_cents,
    0,
  );

  const formatCurrency = (cents: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

  const handleSubmit = async (issue: boolean) => {
    if (!accountId.trim()) {
      setError('Account ID is required.');
      return;
    }
    if (!reason.trim()) {
      setError('A reason is required.');
      return;
    }
    if (lines.some((l) => !l.description.trim())) {
      setError('All line items must have a description.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const result = await api.adminCreditNotes.create({
        account_id: accountId.trim(),
        invoice_id: invoiceId.trim() || undefined,
        reason: reason.trim(),
        lines: lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unit_price_cents: l.unit_price_cents,
        })),
      });
      if (issue && result?.data?.credit_note_id) {
        await api.adminCreditNotes.issue(result.data.credit_note_id);
      }
      router.push('/credit-notes');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create credit note.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#b17ce3]';

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/credit-notes" className="hover:text-arc-text-1 transition-colors">
          Credit Notes
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">New Credit Note</span>
      </nav>

      <h1 className="text-3xl font-bold text-arc-text-1 mb-8">New Credit Note</h1>

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      <div className="space-y-6">
        {/* Credit Note Details */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1">Credit Note Details</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                Account ID *
              </label>
              <input
                type="text"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                placeholder="Enter account ID"
                className={`w-full ${inputClass}`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                Invoice ID (optional)
              </label>
              <input
                type="text"
                value={invoiceId}
                onChange={(e) => setInvoiceId(e.target.value)}
                placeholder="Link to invoice"
                className={`w-full ${inputClass}`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
              Reason *
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="Reason for credit note..."
              className={`w-full ${inputClass} resize-none`}
            />
          </div>
        </div>

        {/* Line Items */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-arc-text-1">Line Items</h2>
            <button
              type="button"
              onClick={addLine}
              className="px-3 py-1 text-xs font-medium text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors"
            >
              + Add Row
            </button>
          </div>

          <div className="hidden sm:grid grid-cols-[1fr_80px_120px_120px_40px] gap-4 px-5 py-2 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
            <span>Description</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Unit Price</span>
            <span className="text-right">Amount</span>
            <span></span>
          </div>

          <div className="divide-y divide-arc-border-1">
            {lines.map((line, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-[1fr_80px_120px_120px_40px] gap-2 sm:gap-4 items-center px-5 py-3"
              >
                <input
                  type="text"
                  value={line.description}
                  onChange={(e) => updateLine(idx, 'description', e.target.value)}
                  placeholder="Description"
                  className={`w-full ${inputClass}`}
                />
                <input
                  type="number"
                  value={line.quantity}
                  onChange={(e) => updateLine(idx, 'quantity', e.target.value)}
                  min={1}
                  className={`w-full text-right ${inputClass}`}
                />
                <input
                  type="number"
                  value={(line.unit_price_cents / 100).toFixed(2)}
                  onChange={(e) => updateLine(idx, 'unit_price_cents', e.target.value)}
                  step="0.01"
                  min={0}
                  className={`w-full text-right ${inputClass}`}
                />
                <span className="text-sm font-mono tabular-nums font-medium text-arc-text-1 text-right">
                  {formatCurrency(line.quantity * line.unit_price_cents)}
                </span>
                <button
                  type="button"
                  onClick={() => removeLine(idx)}
                  disabled={lines.length <= 1}
                  className="text-arc-text-3 hover:text-red-400 transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-center"
                  title="Remove row"
                >
                  <svg className="h-4 w-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>

          <div className="border-t border-arc-border-1 px-5 py-4">
            <div className="flex justify-between text-sm font-semibold">
              <span className="text-arc-text-1">Subtotal</span>
              <span className="font-mono tabular-nums text-arc-text-1">
                {formatCurrency(subtotalCents)}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3">
          <Link
            href="/credit-notes"
            className="px-4 py-2 text-sm font-medium text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="button"
            onClick={() => handleSubmit(false)}
            disabled={submitting}
            className="px-5 py-2 text-sm font-medium text-arc-text-1 border border-arc-border-1 rounded-lg hover:bg-arc-bg-3 transition-colors disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Save as Draft'}
          </button>
          <button
            type="button"
            onClick={() => handleSubmit(true)}
            disabled={submitting}
            className="px-6 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Save & Issue'}
          </button>
        </div>
      </div>
    </div>
  );
}
