'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Product } from '@arc/shared/lib/types';

type AdjustmentType = 'purchase' | 'sale' | 'adjustment' | 'return' | 'write_off';

const ADJUSTMENT_TYPES: { value: AdjustmentType; label: string; description: string }[] = [
  { value: 'purchase', label: 'Purchase', description: 'Stock received from a supplier or vendor' },
  { value: 'sale', label: 'Sale', description: 'Stock sold to a customer' },
  { value: 'adjustment', label: 'Adjustment', description: 'Manual correction to inventory count' },
  { value: 'return', label: 'Return', description: 'Stock returned by a customer' },
  { value: 'write_off', label: 'Write-off', description: 'Damaged, lost, or expired stock removal' },
];

const REFERENCE_TYPES = [
  { value: '', label: '-- Select --' },
  { value: 'invoice', label: 'Invoice' },
  { value: 'purchase_order', label: 'Purchase Order' },
  { value: 'expense', label: 'Expense' },
  { value: 'manual', label: 'Manual' },
];

export default function AdjustStockPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const productId = params.product_id as string;

  const { data, isLoading, error: loadError } = useApi(
    () => (isAuthenticated && productId ? api.adminProducts.get(productId) : Promise.resolve(null)),
    [isAuthenticated, productId],
  );

  const product: Product | null = data?.data?.product ?? null;

  const [adjustmentType, setAdjustmentType] = useState<AdjustmentType>('purchase');
  const [quantity, setQuantity] = useState<string>('');
  const [referenceType, setReferenceType] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty === 0) {
      setError('Please enter a non-zero quantity.');
      return;
    }

    setSubmitting(true);
    try {
      const body: Record<string, unknown> = {
        adjustment_type: adjustmentType,
        quantity: qty,
        notes: notes.trim() || undefined,
        reference_type: referenceType || undefined,
        reference_id: referenceId.trim() || undefined,
      };

      await api.adminProducts.adjustStock(productId, body as Parameters<typeof api.adminProducts.adjustStock>[1]);
      router.push(`/products/${productId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to adjust stock');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]';
  const labelCls = 'block text-sm font-medium text-arc-text-2 mb-1';

  return (
    <div className="p-8 max-w-3xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/products" className="hover:text-arc-text-1 transition-colors">
          Products &amp; Services
        </Link>
        <span>/</span>
        <Link href={`/products/${productId}`} className="hover:text-arc-text-1 transition-colors">
          {product?.name || 'Product'}
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">Adjust Stock</span>
      </nav>

      <h1 className="text-2xl font-bold text-arc-text-1 mb-6">Adjust Stock</h1>

      {/* Loading */}
      {(isLoading || authLoading) && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {loadError && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 mb-6">
          {loadError}
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      {!isLoading && !authLoading && product && (
        <>
          {/* Current Stock Card */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 mb-6">
            <h2 className="text-sm font-semibold text-arc-text-2 mb-3">Current Stock</h2>
            <div className="flex items-baseline gap-6">
              <div>
                <p className="text-sm text-arc-text-3">Product</p>
                <p className="text-arc-text-1 font-medium">{product.name}</p>
              </div>
              {product.sku && (
                <div>
                  <p className="text-sm text-arc-text-3">SKU</p>
                  <p className="text-arc-text-1 font-medium">{product.sku}</p>
                </div>
              )}
              <div>
                <p className="text-sm text-arc-text-3">Quantity on Hand</p>
                <p className="text-3xl font-bold text-arc-text-1">{product.quantity_on_hand ?? 0}</p>
              </div>
              {product.reorder_point != null && (
                <div>
                  <p className="text-sm text-arc-text-3">Reorder Point</p>
                  <p className="text-arc-text-1 font-medium">{product.reorder_point}</p>
                </div>
              )}
            </div>
          </div>

          {/* Adjustment Form */}
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-5">
              {/* Adjustment Type */}
              <div>
                <label className={labelCls}>Adjustment Type</label>
                <div className="flex flex-wrap gap-2 mt-1">
                  {ADJUSTMENT_TYPES.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setAdjustmentType(t.value)}
                      className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
                        adjustmentType === t.value
                          ? 'bg-[#b17ce3] text-white border-[#b17ce3]'
                          : 'bg-arc-bg-3 text-arc-text-2 border-arc-border-1 hover:border-arc-border-2'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-arc-text-3 mt-2">
                  {ADJUSTMENT_TYPES.find((t) => t.value === adjustmentType)?.description}
                </p>
              </div>

              {/* Quantity */}
              <div>
                <label className={labelCls}>
                  Quantity <span className="text-red-400">*</span>
                </label>
                <input
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="Enter quantity (negative for removals)"
                  className={inputCls}
                  required
                />
                <p className="text-xs text-arc-text-3 mt-1">
                  Use a positive number to add stock or a negative number for sales and write-offs.
                </p>
              </div>

              {/* Reference Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Reference Type</label>
                  <select
                    value={referenceType}
                    onChange={(e) => setReferenceType(e.target.value)}
                    className={inputCls}
                  >
                    {REFERENCE_TYPES.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Reference ID</label>
                  <input
                    type="text"
                    value={referenceId}
                    onChange={(e) => setReferenceId(e.target.value)}
                    placeholder="e.g. INV-001234"
                    className={inputCls}
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className={labelCls}>Notes</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="Reason for adjustment..."
                  className={`${inputCls} resize-none`}
                />
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3">
              <Link
                href={`/products/${productId}`}
                className="px-4 py-2 text-sm font-medium text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Adjustment'}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
