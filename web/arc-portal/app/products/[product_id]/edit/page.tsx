'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { ProductCategory } from '@arc/shared/lib/types';

// ---------------------------------------------------------------------------
// Constants (same as new page)
// ---------------------------------------------------------------------------

const CURRENCIES = [
  { value: 'USD', label: 'USD - US Dollar' },
  { value: 'EUR', label: 'EUR - Euro' },
  { value: 'GBP', label: 'GBP - British Pound' },
  { value: 'CAD', label: 'CAD - Canadian Dollar' },
  { value: 'AUD', label: 'AUD - Australian Dollar' },
];

const UNITS_OF_MEASURE = [
  { value: 'unit', label: 'Unit' },
  { value: 'hour', label: 'Hour' },
  { value: 'sq_ft', label: 'Square Foot' },
  { value: 'kg', label: 'Kilogram' },
  { value: 'lb', label: 'Pound' },
  { value: 'piece', label: 'Piece' },
  { value: 'box', label: 'Box' },
  { value: 'case', label: 'Case' },
];

const inputClass =
  'w-full bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]';
const labelClass = 'block text-sm font-medium text-arc-text-2 mb-1';
const disabledClass = 'opacity-50 cursor-not-allowed';

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function EditProductPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const productId = params.product_id as string;

  // ---- Load existing product ----
  const { data, isLoading, error: loadError } = useApi(
    () => {
      if (!isAuthenticated || !productId) return Promise.resolve(null);
      return api.adminProducts.get(productId);
    },
    [isAuthenticated, productId],
  );

  const product = data?.data?.product ?? null;

  // ---- Load categories ----
  const { data: catData } = useApi(
    () => (isAuthenticated ? api.adminProductCategories.list(true) : Promise.resolve(null)),
    [isAuthenticated],
  );
  const categories: ProductCategory[] = catData?.data?.categories ?? [];

  // ---- Form state ----
  const [form, setForm] = useState({
    name: '',
    sku: '',
    type: 'product' as 'product' | 'service',
    category_id: '',
    description: '',
    unit_price: '',
    cost_price: '',
    currency: 'USD',
    track_inventory: true,
    unit_of_measure: 'unit',
    reorder_point: '',
    reorder_quantity: '',
    image_url: '',
    notes: '',
    status: 'active' as string,
  });

  const [populated, setPopulated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ---- Populate form from loaded product ----
  useEffect(() => {
    if (product && !populated) {
      setForm({
        name: product.name,
        sku: product.sku,
        type: product.type,
        category_id: product.category_id ?? '',
        description: product.description ?? '',
        unit_price: (product.unit_price_cents / 100).toFixed(2),
        cost_price: product.cost_price_cents ? (product.cost_price_cents / 100).toFixed(2) : '',
        currency: product.currency || 'USD',
        track_inventory: !!product.is_trackable,
        unit_of_measure: product.unit_of_measure || 'unit',
        reorder_point: product.reorder_point ? String(product.reorder_point) : '',
        reorder_quantity: product.reorder_quantity ? String(product.reorder_quantity) : '',
        image_url: product.image_url ?? '',
        notes: product.notes ?? '',
        status: product.status,
      });
      setPopulated(true);
    }
  }, [product, populated]);

  // ---- Helpers ----
  const set = (key: string, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!form.name.trim()) {
      setError('Name is required.');
      return;
    }
    if (!form.unit_price || isNaN(parseFloat(form.unit_price)) || parseFloat(form.unit_price) < 0) {
      setError('Please enter a valid unit price.');
      return;
    }

    const unitPriceCents = Math.round(parseFloat(form.unit_price) * 100);
    const costPriceCents = form.cost_price ? Math.round(parseFloat(form.cost_price) * 100) : undefined;

    setSubmitting(true);
    try {
      await api.adminProducts.update(productId, {
        name: form.name.trim(),
        description: form.description.trim() || null,
        category_id: form.category_id || null,
        unit_price_cents: unitPriceCents,
        cost_price_cents: costPriceCents ?? 0,
        currency: form.currency,
        unit_of_measure: form.type === 'product' ? form.unit_of_measure : 'unit',
        is_trackable: form.type === 'product' ? form.track_inventory : false,
        reorder_point: form.type === 'product' && form.reorder_point ? parseInt(form.reorder_point, 10) : 0,
        reorder_quantity: form.type === 'product' && form.reorder_quantity ? parseInt(form.reorder_quantity, 10) : 0,
        image_url: form.image_url.trim() || null,
        notes: form.notes.trim() || null,
      });
      router.push(`/products/${productId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update product');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      {/* Breadcrumb */}
      <div className="mb-8">
        <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-4">
          <Link href="/products" className="hover:text-arc-text-1 transition-colors">
            Products &amp; Services
          </Link>
          <span>/</span>
          <Link href={`/products/${productId}`} className="hover:text-arc-text-1 transition-colors">
            {product?.name || 'Product'}
          </Link>
          <span>/</span>
          <span className="text-arc-text-1">Edit</span>
        </nav>
        <h1 className="text-3xl font-bold text-arc-text-1">Edit Product</h1>
        <p className="mt-2 text-arc-text-2">Update product or service details</p>
      </div>

      {/* Loading */}
      {(isLoading || authLoading) && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* Load Error */}
      {loadError && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 mb-6">
          {loadError}
        </div>
      )}

      {!isLoading && !authLoading && !loadError && product && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-3 text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Section 1: Basic Information */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
            <h2 className="text-lg font-semibold text-arc-text-1 mb-5">Basic Information</h2>
            <div className="space-y-4">
              {/* Name */}
              <div>
                <label className={labelClass}>
                  Name <span className="text-red-400">*</span>
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => set('name', e.target.value)}
                  placeholder="e.g. Fine Art Giclee Print 24x36"
                  className={inputClass}
                />
              </div>

              {/* SKU (disabled) */}
              <div>
                <label className={labelClass}>SKU</label>
                <input
                  type="text"
                  value={form.sku}
                  disabled
                  className={`${inputClass} ${disabledClass} uppercase`}
                />
                <p className="mt-1 text-xs text-arc-text-3">SKU cannot be changed after creation.</p>
              </div>

              {/* Type (disabled) */}
              <div>
                <label className={labelClass}>Type</label>
                <div className="inline-flex rounded-lg overflow-hidden border border-arc-border-1">
                  <div
                    className={`px-5 py-2 text-sm font-medium ${
                      form.type === 'product'
                        ? 'bg-[#b17ce3] text-arc-bg-1'
                        : 'bg-arc-bg-3 text-arc-text-3'
                    } ${disabledClass}`}
                  >
                    Product
                  </div>
                  <div
                    className={`px-5 py-2 text-sm font-medium ${
                      form.type === 'service'
                        ? 'bg-[#b17ce3] text-arc-bg-1'
                        : 'bg-arc-bg-3 text-arc-text-3'
                    } ${disabledClass}`}
                  >
                    Service
                  </div>
                </div>
                <p className="mt-1 text-xs text-arc-text-3">Type cannot be changed after creation.</p>
              </div>

              {/* Category */}
              <div>
                <label className={labelClass}>Category</label>
                <select
                  value={form.category_id}
                  onChange={(e) => set('category_id', e.target.value)}
                  className={inputClass}
                >
                  <option value="">-- Select Category --</option>
                  {categories.map((c) => (
                    <option key={c.category_id} value={c.category_id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Description */}
              <div>
                <label className={labelClass}>Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => set('description', e.target.value)}
                  rows={3}
                  placeholder="Brief description of this product or service..."
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Pricing */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
            <h2 className="text-lg font-semibold text-arc-text-1 mb-5">Pricing</h2>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                {/* Unit Price */}
                <div>
                  <label className={labelClass}>
                    Unit Price (sell price) <span className="text-red-400">*</span>
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-arc-text-3 text-sm">$</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.unit_price}
                      onChange={(e) => set('unit_price', e.target.value)}
                      placeholder="0.00"
                      className={`${inputClass} pl-7`}
                    />
                  </div>
                </div>

                {/* Cost Price */}
                <div>
                  <label className={labelClass}>Cost Price</label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-arc-text-3 text-sm">$</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.cost_price}
                      onChange={(e) => set('cost_price', e.target.value)}
                      placeholder="0.00"
                      className={`${inputClass} pl-7`}
                    />
                  </div>
                </div>
              </div>

              {/* Currency */}
              <div>
                <label className={labelClass}>Currency</label>
                <select
                  value={form.currency}
                  onChange={(e) => set('currency', e.target.value)}
                  className={inputClass}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Inventory Settings (product only) */}
          {form.type === 'product' && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <h2 className="text-lg font-semibold text-arc-text-1 mb-5">Inventory Settings</h2>
              <div className="space-y-4">
                {/* Track Inventory toggle */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => set('track_inventory', !form.track_inventory)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      form.track_inventory ? 'bg-[#b17ce3]' : 'bg-arc-bg-3'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transform transition-transform ${
                        form.track_inventory ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                  <label className="text-sm font-medium text-arc-text-2">Track Inventory</label>
                </div>

                {/* Unit of Measure */}
                <div>
                  <label className={labelClass}>Unit of Measure</label>
                  <select
                    value={form.unit_of_measure}
                    onChange={(e) => set('unit_of_measure', e.target.value)}
                    className={inputClass}
                  >
                    {UNITS_OF_MEASURE.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* Reorder Point */}
                  <div>
                    <label className={labelClass}>Reorder Point</label>
                    <input
                      type="number"
                      min="0"
                      value={form.reorder_point}
                      onChange={(e) => set('reorder_point', e.target.value)}
                      placeholder="0"
                      className={inputClass}
                    />
                  </div>

                  {/* Reorder Quantity */}
                  <div>
                    <label className={labelClass}>Reorder Quantity</label>
                    <input
                      type="number"
                      min="0"
                      value={form.reorder_quantity}
                      onChange={(e) => set('reorder_quantity', e.target.value)}
                      placeholder="0"
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Section 4: Additional */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
            <h2 className="text-lg font-semibold text-arc-text-1 mb-5">Additional</h2>
            <div className="space-y-4">
              {/* Image URL */}
              <div>
                <label className={labelClass}>Image URL</label>
                <input
                  type="text"
                  value={form.image_url}
                  onChange={(e) => set('image_url', e.target.value)}
                  placeholder="https://..."
                  className={inputClass}
                />
              </div>

              {/* Notes */}
              <div>
                <label className={labelClass}>Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => set('notes', e.target.value)}
                  rows={3}
                  placeholder="Internal notes about this item..."
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between pt-2">
            <Link
              href={`/products/${productId}`}
              className="px-4 py-2 text-sm font-medium text-arc-text-2 hover:text-arc-text-1 transition-colors"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
