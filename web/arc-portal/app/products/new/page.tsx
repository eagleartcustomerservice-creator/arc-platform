'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { ProductCategory } from '@arc/shared/lib/types';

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

export default function NewProductPage() {
  const router = useRouter();
  const { isAuthenticated } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data: catData } = useApi(
    () => (isAuthenticated ? api.adminProductCategories.list(true) : Promise.resolve(null)),
    [isAuthenticated],
  );
  const categories: ProductCategory[] = catData?.data?.categories ?? [];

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
    initial_stock: '',
    image_url: '',
    notes: '',
  });

  const set = (key: string, value: string | boolean) => setForm((f) => ({ ...f, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validate required fields
    if (!form.name.trim()) {
      setError('Name is required.');
      return;
    }
    if (!form.sku.trim()) {
      setError('SKU is required.');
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
      const res = await api.adminProducts.create({
        name: form.name.trim(),
        sku: form.sku.trim().toUpperCase(),
        type: form.type,
        unit_price_cents: unitPriceCents,
        description: form.description.trim() || undefined,
        category_id: form.category_id || undefined,
        cost_price_cents: costPriceCents,
        currency: form.currency,
        unit_of_measure: form.type === 'product' ? form.unit_of_measure : 'unit',
        is_trackable: form.type === 'product' ? form.track_inventory : false,
        reorder_point: form.type === 'product' && form.reorder_point ? parseInt(form.reorder_point, 10) : undefined,
        reorder_quantity: form.type === 'product' && form.reorder_quantity ? parseInt(form.reorder_quantity, 10) : undefined,
        quantity_on_hand: form.type === 'product' && form.initial_stock ? parseInt(form.initial_stock, 10) : undefined,
        image_url: form.image_url.trim() || undefined,
        notes: form.notes.trim() || undefined,
      });

      const productId = res.data?.product?.product_id;
      if (!productId) throw new Error('Failed to create product');
      router.push(`/products/${productId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create product');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-2xl mx-auto">
      {/* Breadcrumb */}
      <div className="mb-8">
        <div className="flex items-center gap-2 text-sm text-arc-text-3 mb-4">
          <Link href="/products" className="hover:text-arc-text-2 transition-colors">
            Products & Services
          </Link>
          <span>/</span>
          <span className="text-arc-text-2">New</span>
        </div>
        <h1 className="text-3xl font-bold text-arc-text-1">New Product or Service</h1>
        <p className="mt-2 text-arc-text-2">Add a new item to your catalog</p>
      </div>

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

            {/* SKU */}
            <div>
              <label className={labelClass}>
                SKU <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => set('sku', e.target.value.toUpperCase())}
                placeholder="e.g. PRINT-GIC-2436"
                className={`${inputClass} uppercase`}
              />
              <p className="mt-1 text-xs text-arc-text-3">Unique stock keeping unit code. Automatically uppercased.</p>
            </div>

            {/* Type toggle */}
            <div>
              <label className={labelClass}>
                Type <span className="text-red-400">*</span>
              </label>
              <div className="inline-flex rounded-lg overflow-hidden border border-arc-border-1">
                <button
                  type="button"
                  onClick={() => set('type', 'product')}
                  className={`px-5 py-2 text-sm font-medium transition-colors ${
                    form.type === 'product'
                      ? 'bg-[#b17ce3] text-arc-bg-1'
                      : 'bg-arc-bg-3 text-arc-text-2 hover:text-arc-text-1'
                  }`}
                >
                  Product
                </button>
                <button
                  type="button"
                  onClick={() => set('type', 'service')}
                  className={`px-5 py-2 text-sm font-medium transition-colors ${
                    form.type === 'service'
                      ? 'bg-[#b17ce3] text-arc-bg-1'
                      : 'bg-arc-bg-3 text-arc-text-2 hover:text-arc-text-1'
                  }`}
                >
                  Service
                </button>
              </div>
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

              <div className="grid grid-cols-3 gap-4">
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

                {/* Initial Stock */}
                <div>
                  <label className={labelClass}>Initial Stock</label>
                  <input
                    type="number"
                    min="0"
                    value={form.initial_stock}
                    onChange={(e) => set('initial_stock', e.target.value)}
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
            href="/products"
            className="px-4 py-2 text-sm font-medium text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
          >
            {submitting ? 'Creating...' : 'Save Product'}
          </button>
        </div>
      </form>
    </div>
  );
}
