'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Vendor, Product } from '@arc/shared/lib/types';

interface LineItem {
  product_id: string;
  description: string;
  quantity: number;
  unit_price: number; // dollars (display value)
}

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF'];

export default function NewPurchaseOrderPage() {
  const router = useRouter();
  const { isAuthenticated } = useAuth();

  // Order details
  const [vendorId, setVendorId] = useState('');
  const [orderDate, setOrderDate] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [currency, setCurrency] = useState('USD');

  // Line items
  const [lines, setLines] = useState<LineItem[]>([
    { product_id: '', description: '', quantity: 1, unit_price: 0 },
  ]);

  // Shipping & Notes
  const [shippingAddress, setShippingAddress] = useState('');
  const [notes, setNotes] = useState('');

  // Data sources
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  // Form state
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch vendors and products
  useEffect(() => {
    if (!isAuthenticated) return;
    api.adminVendors.list({ limit: 500 })
      .then((res) => setVendors(res?.data?.vendors ?? []))
      .catch(() => {});
    api.adminProducts.list({ limit: 500 })
      .then((res) => setProducts(res?.data?.products ?? []))
      .catch(() => {});
  }, [isAuthenticated]);

  const addLine = () => {
    setLines([...lines, { product_id: '', description: '', quantity: 1, unit_price: 0 }]);
  };

  const removeLine = (index: number) => {
    if (lines.length <= 1) return;
    setLines(lines.filter((_, i) => i !== index));
  };

  const updateLine = (index: number, field: keyof LineItem, value: string | number) => {
    const updated = [...lines];
    if (field === 'product_id') {
      const productId = value as string;
      const product = products.find((p) => p.product_id === productId);
      updated[index] = {
        ...updated[index],
        product_id: productId,
        description: product ? product.name : updated[index].description,
        unit_price: product ? product.unit_price_cents / 100 : updated[index].unit_price,
      };
    } else if (field === 'description') {
      updated[index] = { ...updated[index], description: value as string };
    } else if (field === 'quantity') {
      updated[index] = { ...updated[index], quantity: Number(value) || 0 };
    } else if (field === 'unit_price') {
      updated[index] = { ...updated[index], unit_price: Number(value) || 0 };
    }
    setLines(updated);
  };

  const subtotalCents = lines.reduce(
    (sum, line) => sum + Math.round(line.unit_price * 100) * line.quantity,
    0,
  );

  const formatCurrency = (cents: number) =>
    '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!vendorId) {
      setError('Please select a vendor.');
      return;
    }
    if (lines.some((l) => !l.description.trim())) {
      setError('All line items must have a description.');
      return;
    }
    if (lines.every((l) => l.unit_price === 0)) {
      setError('At least one line item must have a price.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const body: Parameters<typeof api.adminPurchaseOrders.create>[0] = {
        vendor_id: vendorId,
        order_date: orderDate || undefined,
        expected_date: expectedDate || undefined,
        currency: currency.toLowerCase(),
        shipping_address: shippingAddress.trim() || undefined,
        notes: notes.trim() || undefined,
        lines: lines.map((l) => ({
          product_id: l.product_id || undefined,
          description: l.description,
          quantity: l.quantity,
          unit_price_cents: Math.round(l.unit_price * 100),
        })),
      };

      const res = await api.adminPurchaseOrders.create(body);
      const poId = res?.data?.order?.po_id;
      router.push(poId ? `/purchase-orders/${poId}` : '/purchase-orders');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create purchase order.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]';
  const labelCls = 'block text-sm font-medium text-arc-text-2 mb-1';

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/purchase-orders" className="hover:text-arc-text-1 transition-colors">
          Purchase Orders
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">New</span>
      </nav>

      <h1 className="text-2xl font-bold text-arc-text-1 mb-6">New Purchase Order</h1>

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Order Details */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Order Details</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>
                Vendor <span className="text-red-400">*</span>
              </label>
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
                className={inputCls}
                required
              >
                <option value="">Select a vendor...</option>
                {vendors.map((v) => (
                  <option key={v.vendor_id} value={v.vendor_id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Currency</label>
              <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputCls}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Order Date</label>
              <input
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Expected Delivery Date</label>
              <input
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className={inputCls}
              />
            </div>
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
              + Add Line
            </button>
          </div>

          {/* Line Items Header */}
          <div className="hidden sm:grid grid-cols-[1fr_1fr_80px_120px_120px_40px] gap-4 px-5 py-2 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
            <span>Product</span>
            <span>Description</span>
            <span className="text-right">Qty</span>
            <span className="text-right">Unit Price</span>
            <span className="text-right">Line Total</span>
            <span></span>
          </div>

          <div className="divide-y divide-arc-border-1">
            {lines.map((line, idx) => (
              <div
                key={idx}
                className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_80px_120px_120px_40px] gap-2 sm:gap-4 items-center px-5 py-3"
              >
                <select
                  value={line.product_id}
                  onChange={(e) => updateLine(idx, 'product_id', e.target.value)}
                  className={inputCls}
                >
                  <option value="">-- Select product --</option>
                  {products.map((p) => (
                    <option key={p.product_id} value={p.product_id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={line.description}
                  onChange={(e) => updateLine(idx, 'description', e.target.value)}
                  placeholder="Description"
                  className={inputCls}
                  required
                />
                <input
                  type="number"
                  value={line.quantity}
                  onChange={(e) => updateLine(idx, 'quantity', e.target.value)}
                  min={1}
                  className={`text-right ${inputCls}`}
                />
                <input
                  type="number"
                  value={line.unit_price || ''}
                  onChange={(e) => updateLine(idx, 'unit_price', e.target.value)}
                  step="0.01"
                  min={0}
                  placeholder="0.00"
                  className={`text-right ${inputCls}`}
                />
                <span className="text-sm font-mono tabular-nums font-medium text-arc-text-1 text-right">
                  {formatCurrency(Math.round(line.unit_price * 100) * line.quantity)}
                </span>
                <button
                  type="button"
                  onClick={() => removeLine(idx)}
                  disabled={lines.length <= 1}
                  className="text-arc-text-3 hover:text-red-400 transition-colors disabled:opacity-30 disabled:cursor-not-allowed text-center"
                  title="Remove line"
                >
                  <svg className="h-4 w-4 mx-auto" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}
          </div>

          {/* Subtotal */}
          <div className="border-t border-arc-border-1 px-5 py-4">
            <div className="flex justify-between text-sm font-semibold">
              <span className="text-arc-text-1">Subtotal</span>
              <span className="font-mono tabular-nums text-arc-text-1">
                {formatCurrency(subtotalCents)}
              </span>
            </div>
          </div>
        </div>

        {/* Shipping & Notes */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Shipping & Notes</h2>

          <div>
            <label className={labelCls}>Shipping Address</label>
            <textarea
              value={shippingAddress}
              onChange={(e) => setShippingAddress(e.target.value)}
              placeholder="Delivery address for this order..."
              rows={3}
              className={`${inputCls} resize-none`}
            />
          </div>
          <div>
            <label className={labelCls}>Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Internal notes about this purchase order..."
              rows={3}
              className={`${inputCls} resize-none`}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3">
          <Link
            href="/purchase-orders"
            className="px-4 py-2 text-sm font-medium text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save as Draft'}
          </button>
        </div>
      </form>
    </div>
  );
}
