'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { BillingAccountExtended } from '@arc/shared/lib/types';

interface LineItem {
  description: string;
  quantity: number;
  unit_price_cents: number;
  sku: string;
}

export default function NewInvoicePage() {
  const router = useRouter();
  const { isAuthenticated } = useAuth();

  const [accountId, setAccountId] = useState('');
  const [accountSearch, setAccountSearch] = useState('');
  const [accounts, setAccounts] = useState<BillingAccountExtended[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [kind, setKind] = useState<'one_off' | 'net_terms'>('one_off');
  const [termsDays, setTermsDays] = useState(30);
  const [currency, setCurrency] = useState('USD');
  const [taxCents, setTaxCents] = useState(0);
  const [lines, setLines] = useState<LineItem[]>([
    { description: '', quantity: 1, unit_price_cents: 0, sku: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch accounts for the dropdown
  useEffect(() => {
    if (!isAuthenticated) return;
    api.adminCustomers.list({ limit: 200 }).then((res) => {
      setAccounts(res?.data?.accounts ?? []);
    }).catch(() => {});
  }, [isAuthenticated]);

  const filteredAccounts = accounts.filter((a) =>
    !accountSearch || a.name.toLowerCase().includes(accountSearch.toLowerCase()) || a.account_id.includes(accountSearch),
  );

  const selectedAccount = accounts.find((a) => a.account_id === accountId);

  const addLine = () => {
    setLines([...lines, { description: '', quantity: 1, unit_price_cents: 0, sku: '' }]);
  };

  const removeLine = (index: number) => {
    if (lines.length <= 1) return;
    setLines(lines.filter((_, i) => i !== index));
  };

  const updateLine = (index: number, field: keyof LineItem, value: string | number) => {
    const updated = [...lines];
    if (field === 'description' || field === 'sku') {
      updated[index] = { ...updated[index], [field]: value as string };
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

  const totalCents = subtotalCents + taxCents;

  const formatCurrency = (cents: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

  const handleSubmit = async () => {
    if (!accountId.trim()) {
      setError('Please select a customer account.');
      return;
    }
    if (lines.some((l) => !l.description.trim())) {
      setError('All line items must have a description.');
      return;
    }
    if (lines.every((l) => l.unit_price_cents === 0)) {
      setError('At least one line item must have a price.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await api.adminBilling.create({
        account_id: accountId.trim(),
        kind,
        currency,
        terms_days: kind === 'net_terms' ? termsDays : undefined,
        lines: lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unit_price_cents: l.unit_price_cents,
          sku: l.sku || undefined,
        })),
        tax_cents: taxCents > 0 ? taxCents : undefined,
      });
      router.push(`/billing/${res.data.invoice_id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create invoice.');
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
        <Link href="/billing" className="hover:text-arc-text-1 transition-colors">
          Invoices
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">New Invoice</span>
      </nav>

      <h1 className="text-3xl font-bold text-arc-text-1 mb-8">New Invoice</h1>

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      <div className="space-y-6">
        {/* Invoice Details */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1">Invoice Details</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Account Selector */}
            <div className="relative">
              <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                Customer Account
              </label>
              {selectedAccount ? (
                <div className="flex items-center gap-2">
                  <div className={`flex-1 ${inputClass} flex items-center justify-between`}>
                    <span className="truncate">{selectedAccount.name}</span>
                    <button
                      type="button"
                      onClick={() => { setAccountId(''); setAccountSearch(''); }}
                      className="text-arc-text-3 hover:text-red-400 ml-2 shrink-0"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <input
                    type="text"
                    value={accountSearch}
                    onChange={(e) => { setAccountSearch(e.target.value); setShowDropdown(true); }}
                    onFocus={() => setShowDropdown(true)}
                    placeholder="Search customers..."
                    className={`w-full ${inputClass}`}
                  />
                  {showDropdown && (
                    <div className="absolute z-20 top-full left-0 right-0 mt-1 bg-arc-bg-2 border border-arc-border-1 rounded-lg shadow-xl max-h-48 overflow-y-auto">
                      {filteredAccounts.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-arc-text-3">No accounts found</div>
                      ) : filteredAccounts.slice(0, 20).map((acc) => (
                        <button
                          key={acc.account_id}
                          type="button"
                          onClick={() => {
                            setAccountId(acc.account_id);
                            setAccountSearch('');
                            setShowDropdown(false);
                            if (acc.currency) setCurrency(acc.currency);
                          }}
                          className="w-full text-left px-3 py-2 text-sm hover:bg-arc-bg-3 transition-colors flex items-center justify-between"
                        >
                          <span className="text-arc-text-1 truncate">{acc.name}</span>
                          <span className="text-xs text-arc-text-3 ml-2 shrink-0">{acc.account_id.slice(0, 8)}...</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Invoice Kind */}
            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                Invoice Type
              </label>
              <div className="flex rounded-lg overflow-hidden border border-arc-border-1">
                {(['one_off', 'net_terms'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
                      kind === k
                        ? 'bg-[#b17ce3] text-white'
                        : 'bg-arc-bg-3 text-arc-text-2 hover:text-arc-text-1'
                    }`}
                  >
                    {k === 'one_off' ? 'One-Off' : 'Net Terms'}
                  </button>
                ))}
              </div>
            </div>

            {/* Currency */}
            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className={`w-full ${inputClass}`}
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>

            {/* Net Terms Days */}
            {kind === 'net_terms' && (
              <div>
                <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                  Payment Terms (Days)
                </label>
                <input
                  type="number"
                  value={termsDays}
                  onChange={(e) => setTermsDays(Number(e.target.value) || 30)}
                  min={1}
                  className={`w-full ${inputClass}`}
                />
              </div>
            )}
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

          {/* Line Items Header */}
          <div className="hidden sm:grid grid-cols-[1fr_100px_80px_120px_120px_40px] gap-4 px-5 py-2 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
            <span>Description</span>
            <span>SKU</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Unit Price</span>
            <span className="text-right">Amount</span>
            <span></span>
          </div>

          <div className="divide-y divide-arc-border-1">
            {lines.map((line, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-[1fr_100px_80px_120px_120px_40px] gap-2 sm:gap-4 items-center px-5 py-3"
              >
                <input
                  type="text"
                  value={line.description}
                  onChange={(e) => updateLine(idx, 'description', e.target.value)}
                  placeholder="Description"
                  className={`w-full ${inputClass}`}
                />
                <input
                  type="text"
                  value={line.sku}
                  onChange={(e) => updateLine(idx, 'sku', e.target.value)}
                  placeholder="SKU"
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

          {/* Totals */}
          <div className="border-t border-arc-border-1 px-5 py-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-arc-text-2">Subtotal</span>
              <span className="font-mono tabular-nums text-arc-text-1">
                {formatCurrency(subtotalCents)}
              </span>
            </div>
            <div className="flex justify-between items-center text-sm">
              <span className="text-arc-text-2">Tax</span>
              <input
                type="number"
                value={(taxCents / 100).toFixed(2)}
                onChange={(e) => setTaxCents(Math.round(Number(e.target.value) * 100))}
                step="0.01"
                min={0}
                className={`w-32 text-right ${inputClass}`}
              />
            </div>
            <div className="flex justify-between text-sm font-semibold pt-2 border-t border-arc-border-1">
              <span className="text-arc-text-1">Total</span>
              <span className="font-mono tabular-nums text-arc-text-1">
                {formatCurrency(totalCents)}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3">
          <Link
            href="/billing"
            className="px-4 py-2 text-sm font-medium text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="px-6 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
          >
            {submitting ? 'Creating...' : 'Create Draft Invoice'}
          </button>
        </div>
      </div>
    </div>
  );
}
