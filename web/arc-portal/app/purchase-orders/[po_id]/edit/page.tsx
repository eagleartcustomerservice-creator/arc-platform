'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { PurchaseOrder, Product, Vendor } from '@arc/shared/lib/types';

interface LineItem {
  product_id?: string;
  description: string;
  quantity: number;
  unit_price_cents: number;
}

export default function EditPurchaseOrderPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const poId = params.po_id as string;

  // Load existing PO
  const { data, isLoading, error: loadError } = useApi(
    () => {
      if (!isAuthenticated || !poId) return Promise.resolve(null);
      return api.adminPurchaseOrders.get(poId);
    },
    [isAuthenticated, poId],
  );

  const order: PurchaseOrder | null = data?.data?.order ?? null;

  // Load vendors
  const { data: vendorsData } = useApi(
    () => (isAuthenticated ? api.adminVendors.list({ limit: 200 }) : Promise.resolve(null)),
    [isAuthenticated],
  );
  const vendors: Vendor[] = vendorsData?.data?.vendors ?? [];

  // Load products
  const { data: productsData } = useApi(
    () => (isAuthenticated ? api.adminProducts.list({ limit: 200 }) : Promise.resolve(null)),
    [isAuthenticated],
  );
  const products: Product[] = productsData?.data?.products ?? [];

  // Form state
  const [vendorId, setVendorId] = useState('');
  const [orderDate, setOrderDate] = useState('');
  const [expectedDate, setExpectedDate] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [shippingAddress, setShippingAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<LineItem[]>([
    { description: '', quantity: 1, unit_price_cents: 0 },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [populated, setPopulated] = useState(false);

  // Populate form from loaded PO
  useEffect(() => {
    if (order && !populated) {
      setVendorId(order.vendor_id || '');
      setOrderDate(order.order_date?.split('T')[0] || '');
      setExpectedDate(order.expected_date?.split('T')[0] || '');
      setCurrency(order.currency || 'USD');
      setShippingAddress(order.shipping_address || '');
      setNotes(order.notes || '');
      if (order.lines && order.lines.length > 0) {
        setLines(
          order.lines.map((l) => ({
            product_id: l.product_id || undefined,
            description: l.description,
            quantity: l.quantity,
            unit_price_cents: l.unit_price_cents,
          })),
        );
      }
      setPopulated(true);
    }
  }, [order, populated]);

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
    } else if (field === 'product_id') {
      const productId = value as string;
      const product = products.find((p) => p.product_id === productId);
      updated[index] = {
        ...updated[index],
        product_id: productId || undefined,
        description: product ? product.name : updated[index].description,
        unit_price_cents: product ? product.cost_price_cents || product.unit_price_cents : updated[index].unit_price_cents,
      };
    }
    setLines(updated);
  };

  const subtotalCents = lines.reduce(
    (sum, line) => sum + line.quantity * line.unit_price_cents,
    0,
  );

  const formatCurrency = useCallback((cents: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(cents / 100),
  [currency]);

  const handleSubmit = async () => {
    if (!vendorId.trim()) {
      setError('Please select a vendor.');
      return;
    }
    if (lines.some((l) => !l.description.trim())) {
      setError('All line items must have a description.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await api.adminPurchaseOrders.update(poId, {
        vendor_id: vendorId.trim(),
        order_date: orderDate || null,
        expected_date: expectedDate || null,
        currency: currency || 'USD',
        shipping_address: shippingAddress.trim() || null,
        notes: notes.trim() || null,
        lines: lines.map((l) => ({
          product_id: l.product_id,
          description: l.description,
          quantity: l.quantity,
          unit_price_cents: l.unit_price_cents,
        })),
      });
      router.push(`/purchase-orders/${poId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update purchase order.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#b17ce3]';

  const isNotDraft = order && order.status !== 'draft';

  return (
    <div className="p-8 max-w-4xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/purchase-orders" className="hover:text-arc-text-1 transition-colors">
          Purchase Orders
        </Link>
        <span>/</span>
        <Link href={`/purchase-orders/${poId}`} className="hover:text-arc-text-1 transition-colors">
          {order?.po_number || 'PO'}
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">Edit</span>
      </nav>

      <h1 className="text-3xl font-bold text-arc-text-1 mb-8">Edit Purchase Order</h1>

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

      {/* Not draft warning */}
      {isNotDraft && (
        <div className="px-4 py-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-sm text-amber-400 mb-6">
          Only draft purchase orders can be edited. This order is currently <strong>{order.status}</strong>.
        </div>
      )}

      {/* Form Error */}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400 mb-6">
          {error}
        </div>
      )}

      {!isLoading && !authLoading && !loadError && order && (
        <div className="space-y-6">
          {/* Order Details */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
            <h2 className="text-sm font-semibold text-arc-text-1">Order Details</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                  Vendor
                </label>
                <select
                  value={vendorId}
                  onChange={(e) => setVendorId(e.target.value)}
                  disabled={!!isNotDraft}
                  className={`w-full ${inputClass} ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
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
                <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                  Currency
                </label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  disabled={!!isNotDraft}
                  className={`w-full ${inputClass} ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="CAD">CAD</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                  Order Date
                </label>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  disabled={!!isNotDraft}
                  className={`w-full ${inputClass} ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                  Expected Date
                </label>
                <input
                  type="date"
                  value={expectedDate}
                  onChange={(e) => setExpectedDate(e.target.value)}
                  disabled={!!isNotDraft}
                  className={`w-full ${inputClass} ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                Shipping Address (optional)
              </label>
              <textarea
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                rows={3}
                disabled={!!isNotDraft}
                placeholder="Enter shipping address..."
                className={`w-full ${inputClass} resize-none ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                Notes (optional)
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                disabled={!!isNotDraft}
                placeholder="Internal notes..."
                className={`w-full ${inputClass} resize-none ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-arc-text-1">Line Items</h2>
              {!isNotDraft && (
                <button
                  type="button"
                  onClick={addLine}
                  className="px-3 py-1 text-xs font-medium text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors"
                >
                  + Add Row
                </button>
              )}
            </div>

            {/* Line Items Header */}
            <div className="hidden sm:grid grid-cols-[160px_1fr_80px_120px_120px_40px] gap-4 px-5 py-2 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
              <span>Product</span>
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
                  className="grid grid-cols-1 sm:grid-cols-[160px_1fr_80px_120px_120px_40px] gap-2 sm:gap-4 items-center px-5 py-3"
                >
                  <select
                    value={line.product_id || ''}
                    onChange={(e) => updateLine(idx, 'product_id', e.target.value)}
                    disabled={!!isNotDraft}
                    className={`w-full ${inputClass} ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <option value="">No product</option>
                    {products.map((p) => (
                      <option key={p.product_id} value={p.product_id}>
                        {p.sku} - {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={line.description}
                    onChange={(e) => updateLine(idx, 'description', e.target.value)}
                    placeholder="Description"
                    disabled={!!isNotDraft}
                    className={`w-full ${inputClass} ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
                  />
                  <input
                    type="number"
                    value={line.quantity}
                    onChange={(e) => updateLine(idx, 'quantity', e.target.value)}
                    min={1}
                    disabled={!!isNotDraft}
                    className={`w-full text-right ${inputClass} ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
                  />
                  <input
                    type="number"
                    value={(line.unit_price_cents / 100).toFixed(2)}
                    onChange={(e) => updateLine(idx, 'unit_price_cents', e.target.value)}
                    step="0.01"
                    min={0}
                    disabled={!!isNotDraft}
                    className={`w-full text-right ${inputClass} ${isNotDraft ? 'opacity-50 cursor-not-allowed' : ''}`}
                  />
                  <span className="text-sm font-mono tabular-nums font-medium text-arc-text-1 text-right">
                    {formatCurrency(line.quantity * line.unit_price_cents)}
                  </span>
                  {!isNotDraft ? (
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
                  ) : (
                    <span />
                  )}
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

          {/* Actions */}
          <div className="flex items-center justify-end gap-3">
            <Link
              href={`/purchase-orders/${poId}`}
              className="px-4 py-2 text-sm font-medium text-arc-text-3 hover:text-arc-text-1 transition-colors"
            >
              Cancel
            </Link>
            {!isNotDraft && (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="px-6 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
              >
                {submitting ? 'Saving...' : 'Save Changes'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
