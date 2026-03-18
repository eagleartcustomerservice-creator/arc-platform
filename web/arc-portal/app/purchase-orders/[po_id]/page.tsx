'use client';

import { useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { PurchaseOrder, PurchaseOrderLine } from '@arc/shared/lib/types';

function StatusBadge({ status }: { status: PurchaseOrder['status'] }) {
  const styles: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3',
    sent: 'bg-blue-500/10 text-blue-400',
    partial: 'bg-amber-500/10 text-amber-400',
    received: 'bg-emerald-500/10 text-emerald-400',
    cancelled: 'bg-red-500/10 text-red-400',
  };

  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${styles[status] || styles.draft}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function PurchaseOrderDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const poId = params.po_id as string;

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [receiveQty, setReceiveQty] = useState<Record<string, number>>({});
  const [receiveSuccess, setReceiveSuccess] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useApi(
    () => (isAuthenticated && poId ? api.adminPurchaseOrders.get(poId) : Promise.resolve(null)),
    [isAuthenticated, poId],
  );

  const order: PurchaseOrder | null = data?.data?.order ?? null;

  const formatCents = useCallback((cents: number, currency = 'USD') =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100),
  []);

  const handleAction = async (action: string, fn: () => Promise<unknown>) => {
    setActionLoading(action);
    setActionMessage(null);
    setReceiveSuccess(null);
    try {
      await fn();
      setActionMessage({ type: 'success', text: `${action} completed successfully.` });
      refetch();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : `${action} failed` });
    } finally {
      setActionLoading(null);
    }
  };

  const handleSend = () => handleAction('Send', () => api.adminPurchaseOrders.send(poId));

  const handleCancel = () => {
    handleAction('Cancel', () => api.adminPurchaseOrders.cancel(poId));
    setShowCancelConfirm(false);
  };

  const handleReceive = async () => {
    const lineReceipts = Object.entries(receiveQty)
      .filter(([, qty]) => qty > 0)
      .map(([lineId, qty]) => ({ line_id: lineId, quantity_received: qty }));

    if (lineReceipts.length === 0) {
      setActionMessage({ type: 'error', text: 'Enter a quantity for at least one line item.' });
      return;
    }

    setActionLoading('Receive');
    setActionMessage(null);
    try {
      await api.adminPurchaseOrders.receive(poId, lineReceipts);
      setReceiveSuccess('Goods received successfully.');
      setReceiveQty({});
      refetch();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to receive goods.' });
    } finally {
      setActionLoading(null);
    }
  };

  const updateReceiveQty = (lineId: string, max: number, value: string) => {
    const num = Math.max(0, Math.min(max, Number(value) || 0));
    setReceiveQty((prev) => ({ ...prev, [lineId]: num }));
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/purchase-orders" className="hover:text-arc-text-1 transition-colors">
          Purchase Orders
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">
          {order?.po_number || 'Purchase Order'}
        </span>
      </nav>

      {/* Loading */}
      {(isLoading || authLoading) && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400">
          {error}
        </div>
      )}

      {/* Action Messages */}
      {actionMessage && (
        <div className={`px-4 py-3 rounded-lg text-sm mb-6 ${
          actionMessage.type === 'success'
            ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
            : 'bg-red-500/10 border border-red-500/30 text-red-400'
        }`}>
          {actionMessage.text}
        </div>
      )}

      {receiveSuccess && (
        <div className="px-4 py-3 rounded-lg text-sm mb-6 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
          {receiveSuccess}
        </div>
      )}

      {!isLoading && !authLoading && !error && order && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content -- 2 cols */}
          <div className="lg:col-span-2 space-y-6">
            {/* PO Header */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold text-arc-text-1">
                      {order.po_number || 'Draft PO'}
                    </h1>
                    <StatusBadge status={order.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-arc-text-3">
                    {order.vendor_name && <span>Vendor: {order.vendor_name}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {order.status === 'draft' && (
                    <Link
                      href={`/purchase-orders/${poId}/edit`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                      </svg>
                      Edit
                    </Link>
                  )}
                </div>
              </div>
            </div>

            {/* Order Details */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Order Details</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-arc-text-3">Order Date</span>
                  <p className="text-arc-text-1 mt-0.5">
                    {order.order_date ? new Date(order.order_date).toLocaleDateString() : '--'}
                  </p>
                </div>
                <div>
                  <span className="text-arc-text-3">Expected Date</span>
                  <p className="text-arc-text-1 mt-0.5">
                    {order.expected_date ? new Date(order.expected_date).toLocaleDateString() : '--'}
                  </p>
                </div>
                <div>
                  <span className="text-arc-text-3">Received Date</span>
                  <p className="text-arc-text-1 mt-0.5">
                    {order.received_date ? new Date(order.received_date).toLocaleDateString() : '--'}
                  </p>
                </div>
                <div>
                  <span className="text-arc-text-3">Currency</span>
                  <p className="text-arc-text-1 mt-0.5">{order.currency}</p>
                </div>
              </div>
            </div>

            {/* Line Items */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-arc-border-1">
                <h2 className="text-sm font-semibold text-arc-text-1">Line Items</h2>
              </div>

              <div className="hidden sm:grid grid-cols-[1fr_1fr_80px_120px_120px_100px] gap-4 px-5 py-2 border-b border-arc-border-1 text-xs font-medium uppercase tracking-wider text-arc-text-3">
                <span>Product</span>
                <span>Description</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Unit Price</span>
                <span className="text-right">Line Total</span>
                <span className="text-right">Received</span>
              </div>

              {order.lines && order.lines.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {order.lines.map((line: PurchaseOrderLine) => (
                    <div
                      key={line.line_id}
                      className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_80px_120px_120px_100px] gap-1 sm:gap-4 items-center px-5 py-3"
                    >
                      <div className="min-w-0">
                        {line.product_sku ? (
                          <>
                            <p className="text-xs text-arc-text-3">{line.product_sku}</p>
                            <p className="text-sm text-arc-text-1">{line.product_name || '--'}</p>
                          </>
                        ) : (
                          <span className="text-sm text-arc-text-3">--</span>
                        )}
                      </div>
                      <p className="text-sm text-arc-text-1">{line.description}</p>
                      <span className="text-sm text-arc-text-3 sm:text-right">{line.quantity}</span>
                      <span className="text-sm font-mono tabular-nums text-arc-text-3 sm:text-right">
                        {formatCents(line.unit_price_cents, order.currency)}
                      </span>
                      <span className="text-sm font-mono tabular-nums font-medium text-arc-text-1 sm:text-right">
                        {formatCents(line.amount_cents, order.currency)}
                      </span>
                      <span className="text-sm text-arc-text-3 sm:text-right">
                        {line.quantity_received}/{line.quantity}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-8 text-center text-sm text-arc-text-3">No line items</div>
              )}

              {/* Totals */}
              <div className="border-t border-arc-border-1 px-5 py-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-arc-text-3">Subtotal</span>
                  <span className="font-mono tabular-nums text-arc-text-1">
                    {formatCents(order.subtotal_cents, order.currency)}
                  </span>
                </div>
                {order.tax_cents > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-arc-text-3">Tax</span>
                    <span className="font-mono tabular-nums text-arc-text-1">
                      {formatCents(order.tax_cents, order.currency)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold pt-2 border-t border-arc-border-1">
                  <span className="text-arc-text-1">Total</span>
                  <span className="font-mono tabular-nums text-arc-text-1">
                    {formatCents(order.total_cents, order.currency)}
                  </span>
                </div>
              </div>
            </div>

            {/* Receive Goods */}
            {(order.status === 'sent' || order.status === 'partial') && order.lines && order.lines.length > 0 && (
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-arc-border-1">
                  <h2 className="text-sm font-semibold text-arc-text-1">Receive Goods</h2>
                </div>

                <div className="divide-y divide-arc-border-1">
                  {order.lines.map((line: PurchaseOrderLine) => {
                    const remaining = line.quantity - line.quantity_received;
                    if (remaining <= 0) return null;
                    return (
                      <div
                        key={line.line_id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-arc-text-1">{line.description}</p>
                          <p className="text-xs text-arc-text-3 mt-0.5">
                            {line.quantity_received} of {line.quantity} already received ({remaining} remaining)
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-arc-text-3">Qty:</label>
                          <input
                            type="number"
                            min={0}
                            max={remaining}
                            value={receiveQty[line.line_id] ?? 0}
                            onChange={(e) => updateReceiveQty(line.line_id, remaining, e.target.value)}
                            className="w-20 bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-1.5 text-sm text-arc-text-1 text-right focus:outline-none focus:border-[#b17ce3]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="border-t border-arc-border-1 px-5 py-4 flex justify-end">
                  <button
                    onClick={handleReceive}
                    disabled={!!actionLoading}
                    className="px-5 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Receive' ? 'Recording...' : 'Record Receipt'}
                  </button>
                </div>
              </div>
            )}

            {/* Shipping Address */}
            {order.shipping_address && (
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
                <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Shipping Address</h2>
                <p className="text-sm text-arc-text-2 whitespace-pre-line">{order.shipping_address}</p>
              </div>
            )}

            {/* Notes */}
            {order.notes && (
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
                <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Notes</h2>
                <p className="text-sm text-arc-text-2 whitespace-pre-line">{order.notes}</p>
              </div>
            )}
          </div>

          {/* Sidebar -- 1 col */}
          <div className="space-y-6">
            {/* Actions */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Actions</h3>
              <div className="space-y-3">
                {order.status === 'draft' && (
                  <>
                    <button
                      onClick={handleSend}
                      disabled={!!actionLoading}
                      className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                    >
                      {actionLoading === 'Send' ? 'Sending...' : 'Send to Vendor'}
                    </button>
                    <Link
                      href={`/purchase-orders/${poId}/edit`}
                      className="block w-full px-4 py-2 text-sm font-medium text-center text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors"
                    >
                      Edit Purchase Order
                    </Link>
                  </>
                )}

                {(order.status === 'draft' || order.status === 'sent' || order.status === 'partial') && !showCancelConfirm && (
                  <button
                    onClick={() => setShowCancelConfirm(true)}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                  >
                    Cancel Order
                  </button>
                )}

                {showCancelConfirm && (
                  <div className="space-y-2">
                    <p className="text-sm text-arc-text-2">
                      Are you sure you want to cancel this purchase order? This cannot be undone.
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={handleCancel}
                        disabled={!!actionLoading}
                        className="flex-1 px-3 py-1.5 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                      >
                        {actionLoading === 'Cancel' ? 'Cancelling...' : 'Confirm Cancel'}
                      </button>
                      <button
                        onClick={() => setShowCancelConfirm(false)}
                        className="px-3 py-1.5 text-sm text-arc-text-3 hover:text-arc-text-1 transition-colors"
                      >
                        No
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Details */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-arc-text-3">PO ID</span>
                  <span className="text-xs font-mono text-arc-text-3">{order.po_id.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Vendor</span>
                  <span className="text-arc-text-1">{order.vendor_name || (order.vendor_id ? order.vendor_id.slice(0, 12) + '...' : '--')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Created</span>
                  <span className="text-arc-text-1">{new Date(order.created_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Updated</span>
                  <span className="text-arc-text-1">{new Date(order.updated_at).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {!isLoading && !authLoading && !error && !order && (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-arc-text-3">Purchase order not found.</p>
          <Link href="/purchase-orders" className="text-sm text-[#b17ce3] hover:text-[#9d4edd] mt-2 inline-block">
            Back to Purchase Orders
          </Link>
        </div>
      )}
    </div>
  );
}
