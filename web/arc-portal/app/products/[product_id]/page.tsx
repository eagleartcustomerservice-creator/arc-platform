'use client';

import { useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Product, InventoryTransaction, ProductAttachment } from '@arc/shared/lib/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCents(cents: number, currency = 'USD') {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'bg-emerald-500/10 text-emerald-400',
    inactive: 'bg-arc-bg-3 text-arc-text-3',
    archived: 'bg-red-500/10 text-red-400',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 text-sm font-medium rounded-full ${
        map[status] ?? 'bg-arc-bg-3 text-arc-text-3'
      }`}
    >
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

function TypeBadge({ type }: { type: string }) {
  const cls =
    type === 'product'
      ? 'bg-blue-500/10 text-blue-400'
      : 'bg-amber-500/10 text-amber-400';
  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-sm font-medium rounded-full ${cls}`}>
      {type.charAt(0).toUpperCase() + type.slice(1)}
    </span>
  );
}

function DocTypeBadge({ docType }: { docType: string }) {
  const colors: Record<string, string> = {
    invoice: 'bg-violet-500/10 text-violet-400',
    purchase_order: 'bg-blue-500/10 text-blue-400',
    receipt: 'bg-emerald-500/10 text-emerald-400',
    memo: 'bg-amber-500/10 text-amber-400',
    warranty: 'bg-cyan-500/10 text-cyan-400',
    specification: 'bg-pink-500/10 text-pink-400',
    other: 'bg-arc-bg-3 text-arc-text-3',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${colors[docType] ?? colors.other}`}>
      {docType.replace(/_/g, ' ')}
    </span>
  );
}

function TxTypeBadge({ type }: { type: string }) {
  const colors: Record<string, string> = {
    purchase: 'bg-emerald-500/10 text-emerald-400',
    sale: 'bg-blue-500/10 text-blue-400',
    adjustment: 'bg-amber-500/10 text-amber-400',
    return: 'bg-violet-500/10 text-violet-400',
    transfer: 'bg-cyan-500/10 text-cyan-400',
    write_off: 'bg-red-500/10 text-red-400',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full ${colors[type] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
      {type.replace(/_/g, ' ')}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Attachment document types for the inline form
// ---------------------------------------------------------------------------
const DOC_TYPES = [
  { value: 'invoice', label: 'Invoice' },
  { value: 'purchase_order', label: 'Purchase Order' },
  { value: 'receipt', label: 'Receipt' },
  { value: 'memo', label: 'Memo' },
  { value: 'warranty', label: 'Warranty' },
  { value: 'specification', label: 'Specification' },
  { value: 'other', label: 'Other' },
];

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function ProductDetailPage() {
  const { product_id } = useParams<{ product_id: string }>();
  const router = useRouter();
  const { isAuthenticated } = useAuth();

  // ---- Action state ----
  const [acting, setActing] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  // ---- Attachment form state ----
  const [showAttachForm, setShowAttachForm] = useState(false);
  const [attachForm, setAttachForm] = useState({
    document_type: 'other',
    title: '',
    description: '',
    file_url: '',
  });

  // ---- Data fetchers ----
  const { data: prodData, isLoading, error, refetch: refetchProduct } = useApi(
    () => (isAuthenticated && product_id ? api.adminProducts.get(product_id) : Promise.resolve(null)),
    [isAuthenticated, product_id],
  );

  const { data: txData, refetch: refetchTx } = useApi(
    () =>
      isAuthenticated && product_id
        ? api.adminProducts.getTransactions(product_id, { limit: 10 })
        : Promise.resolve(null),
    [isAuthenticated, product_id],
  );

  const { data: attachData, refetch: refetchAttach } = useApi(
    () =>
      isAuthenticated && product_id
        ? api.adminProducts.listAttachments(product_id)
        : Promise.resolve(null),
    [isAuthenticated, product_id],
  );

  const product: Product | null = prodData?.data?.product ?? null;
  const transactions: InventoryTransaction[] = txData?.data?.transactions ?? [];
  const attachments: ProductAttachment[] = attachData?.data?.attachments ?? [];

  // ---- Helpers ----
  const refetchAll = useCallback(() => {
    refetchProduct();
    refetchTx();
    refetchAttach();
  }, [refetchProduct, refetchTx, refetchAttach]);

  const act = async (fn: () => Promise<unknown>, successMsg?: string) => {
    setActing(true);
    setActionMsg(null);
    try {
      await fn();
      if (successMsg) setActionMsg({ type: 'success', text: successMsg });
      refetchAll();
    } catch (err: unknown) {
      setActionMsg({ type: 'error', text: err instanceof Error ? err.message : 'Action failed' });
    } finally {
      setActing(false);
    }
  };

  // ---- Archive / Reactivate ----
  const handleArchive = () => {
    act(
      () => api.adminProducts.update(product_id, { status: 'archived' }),
      'Product archived.',
    );
    setConfirmArchive(false);
  };

  const handleReactivate = () => {
    act(
      () => api.adminProducts.update(product_id, { status: 'active' }),
      'Product reactivated.',
    );
  };

  // ---- Add attachment ----
  const handleAddAttachment = async () => {
    if (!attachForm.title.trim()) {
      setActionMsg({ type: 'error', text: 'Attachment title is required.' });
      return;
    }
    await act(
      () =>
        api.adminProducts.addAttachment(product_id, {
          document_type: attachForm.document_type,
          title: attachForm.title.trim(),
          description: attachForm.description.trim() || undefined,
          file_url: attachForm.file_url.trim() || undefined,
        }),
      'Attachment added.',
    );
    setAttachForm({ document_type: 'other', title: '', description: '', file_url: '' });
    setShowAttachForm(false);
  };

  // ---- Remove attachment ----
  const handleRemoveAttachment = (attachmentId: string) => {
    act(
      () => api.adminProducts.removeAttachment(product_id, attachmentId),
      'Attachment removed.',
    );
    setConfirmRemoveId(null);
  };

  // ---- Derived state ----
  const isTrackable = product?.type === 'product' && !!product.is_trackable;
  const lowStock = isTrackable && product.quantity_on_hand <= product.reorder_point;
  const available = isTrackable ? product.quantity_on_hand - product.quantity_reserved : 0;
  const marginPct =
    product && product.unit_price_cents > 0 && product.cost_price_cents > 0
      ? (((product.unit_price_cents - product.cost_price_cents) / product.unit_price_cents) * 100).toFixed(1)
      : null;

  // ---- Loading / error ----
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-arc-text-3">Loading...</div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-red-400">{error ?? 'Product not found'}</div>
      </div>
    );
  }

  // ---- Field helper ----
  const Field = ({ label, value }: { label: string; value: React.ReactNode }) => (
    <div>
      <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-1">{label}</p>
      <p className="text-arc-text-1">{value ?? '\u2014'}</p>
    </div>
  );

  const inputClass =
    'w-full bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]';

  return (
    <div className="p-8 max-w-6xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/products" className="hover:text-arc-text-1 transition-colors">
          Products &amp; Services
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">{product.name}</span>
      </nav>

      {/* Action messages */}
      {actionMsg && (
        <div
          className={`mb-4 rounded-lg px-4 py-3 text-sm ${
            actionMsg.type === 'success'
              ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400'
              : 'bg-red-500/10 border border-red-500/20 text-red-400'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {/* Header card */}
      <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6 mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4 flex-wrap">
          <h1 className="text-2xl font-bold text-arc-text-1">{product.name}</h1>
          <span className="font-mono text-xs bg-arc-bg-3 px-2 py-0.5 rounded text-arc-text-2">
            {product.sku}
          </span>
          <TypeBadge type={product.type} />
          <StatusBadge status={product.status} />
        </div>
        <Link
          href={`/products/${product_id}/edit`}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors shrink-0"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
          </svg>
          Edit
        </Link>
      </div>

      {/* Main 2/3 + Sidebar 1/3 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ==================== MAIN COLUMN ==================== */}
        <div className="lg:col-span-2 space-y-6">
          {/* Product Details */}
          <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6">
            <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Product Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Field label="Description" value={product.description || '\u2014'} />
              </div>
              <Field label="Category" value={product.category_name || '\u2014'} />
              <Field label="Unit of Measure" value={product.unit_of_measure} />
            </div>
          </div>

          {/* Pricing */}
          <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6">
            <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Pricing</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Field label="Unit Price" value={formatCents(product.unit_price_cents, product.currency)} />
              <Field label="Cost Price" value={product.cost_price_cents ? formatCents(product.cost_price_cents, product.currency) : '\u2014'} />
              <Field
                label="Margin %"
                value={
                  marginPct ? (
                    <span className={Number(marginPct) > 0 ? 'text-emerald-400' : 'text-red-400'}>
                      {marginPct}%
                    </span>
                  ) : (
                    '\u2014'
                  )
                }
              />
              <Field label="Currency" value={product.currency.toUpperCase()} />
            </div>
          </div>

          {/* Inventory (trackable products only) */}
          {isTrackable && (
            <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-arc-text-1">Inventory</h2>
                <Link
                  href={`/products/${product_id}/adjust`}
                  className="text-sm font-medium text-[#b17ce3] hover:text-[#9d4edd] transition-colors"
                >
                  Adjust Stock
                </Link>
              </div>

              {lowStock && (
                <div className="mb-4 bg-amber-500/10 border border-amber-500/20 rounded-lg px-4 py-3 text-amber-400 text-sm flex items-center gap-2">
                  <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  Low stock warning: Quantity on hand ({product.quantity_on_hand}) is at or below reorder point ({product.reorder_point}).
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div>
                  <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-1">Qty On Hand</p>
                  <p className={`text-arc-text-1 font-semibold text-lg ${lowStock ? 'text-red-400' : ''}`}>
                    {product.quantity_on_hand}
                  </p>
                </div>
                <Field label="Qty Reserved" value={String(product.quantity_reserved)} />
                <div>
                  <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-1">Available</p>
                  <p className="text-arc-text-1 font-semibold text-lg text-emerald-400">{available}</p>
                </div>
                <Field label="Reorder Point" value={String(product.reorder_point)} />
                <Field label="Reorder Qty" value={String(product.reorder_quantity)} />
              </div>
            </div>
          )}

          {/* Attachments */}
          <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-arc-text-1">Attachments</h2>
              {!showAttachForm && (
                <button
                  onClick={() => setShowAttachForm(true)}
                  className="text-sm font-medium text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg px-3 py-1.5 hover:bg-[#b17ce3]/10 transition-colors"
                >
                  + Add Attachment
                </button>
              )}
            </div>

            {/* Inline add form */}
            {showAttachForm && (
              <div className="mb-5 bg-arc-bg-3/50 border border-arc-border-1 rounded-lg p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-arc-text-3 mb-1">Document Type</label>
                    <select
                      value={attachForm.document_type}
                      onChange={(e) => setAttachForm((f) => ({ ...f, document_type: e.target.value }))}
                      className={inputClass}
                    >
                      {DOC_TYPES.map((d) => (
                        <option key={d.value} value={d.value}>{d.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-arc-text-3 mb-1">
                      Title <span className="text-red-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={attachForm.title}
                      onChange={(e) => setAttachForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder="Attachment title"
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-arc-text-3 mb-1">Description</label>
                  <input
                    type="text"
                    value={attachForm.description}
                    onChange={(e) => setAttachForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder="Optional description"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-arc-text-3 mb-1">File URL</label>
                  <input
                    type="text"
                    value={attachForm.file_url}
                    onChange={(e) => setAttachForm((f) => ({ ...f, file_url: e.target.value }))}
                    placeholder="https://..."
                    className={inputClass}
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    onClick={() => {
                      setShowAttachForm(false);
                      setAttachForm({ document_type: 'other', title: '', description: '', file_url: '' });
                    }}
                    className="px-3 py-1.5 text-sm text-arc-text-2 bg-arc-bg-3 rounded-lg hover:bg-arc-bg-3/70 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAddAttachment}
                    disabled={acting}
                    className="px-4 py-1.5 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {acting ? 'Adding...' : 'Add'}
                  </button>
                </div>
              </div>
            )}

            {/* Attachments list */}
            {attachments.length === 0 && !showAttachForm ? (
              <p className="text-sm text-arc-text-3">No attachments yet.</p>
            ) : (
              <div className="divide-y divide-arc-border-1">
                {attachments.map((att) => (
                  <div key={att.attachment_id} className="py-3 flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <DocTypeBadge docType={att.document_type} />
                        <span className="text-sm font-medium text-arc-text-1">{att.title}</span>
                      </div>
                      {att.description && (
                        <p className="text-xs text-arc-text-3">{att.description}</p>
                      )}
                      {att.file_url && (
                        <a
                          href={att.file_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[#b17ce3] hover:underline"
                        >
                          View File &rarr;
                        </a>
                      )}
                      <p className="text-xs text-arc-text-3">{att.created_at.slice(0, 10)}</p>
                    </div>
                    <div>
                      {confirmRemoveId === att.attachment_id ? (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleRemoveAttachment(att.attachment_id)}
                            disabled={acting}
                            className="px-2 py-1 text-xs font-medium text-red-400 bg-red-500/10 rounded hover:bg-red-500/20 transition-colors disabled:opacity-50"
                          >
                            Confirm
                          </button>
                          <button
                            onClick={() => setConfirmRemoveId(null)}
                            className="px-2 py-1 text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmRemoveId(att.attachment_id)}
                          className="text-arc-text-3 hover:text-red-400 transition-colors"
                          title="Remove attachment"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Inventory History (trackable products only) */}
          {isTrackable && (
            <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6">
              <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Inventory History</h2>
              {transactions.length === 0 ? (
                <p className="text-sm text-arc-text-3">No inventory transactions yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-arc-border-1 text-xs text-arc-text-3 uppercase tracking-wider">
                        <th className="text-left py-2 pr-3">Type</th>
                        <th className="text-right py-2 px-3">Quantity</th>
                        <th className="text-left py-2 px-3">Reference</th>
                        <th className="text-left py-2 px-3">Notes</th>
                        <th className="text-left py-2 px-3">Date</th>
                        <th className="text-left py-2 pl-3">Performed By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-arc-border-1">
                      {transactions.map((tx) => (
                        <tr key={tx.transaction_id}>
                          <td className="py-2 pr-3">
                            <TxTypeBadge type={tx.type} />
                          </td>
                          <td className={`py-2 px-3 text-right font-mono tabular-nums ${
                            tx.quantity > 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}>
                            {tx.quantity > 0 ? `+${tx.quantity}` : tx.quantity}
                          </td>
                          <td className="py-2 px-3 text-arc-text-2 truncate max-w-[140px]">
                            {tx.reference_type ? `${tx.reference_type}${tx.reference_id ? `: ${tx.reference_id.slice(0, 8)}` : ''}` : '\u2014'}
                          </td>
                          <td className="py-2 px-3 text-arc-text-3 truncate max-w-[160px]">
                            {tx.notes || '\u2014'}
                          </td>
                          <td className="py-2 px-3 text-arc-text-3 whitespace-nowrap">
                            {tx.created_at.slice(0, 10)}
                          </td>
                          <td className="py-2 pl-3 text-arc-text-3 truncate max-w-[120px]">
                            {tx.performed_by.slice(0, 8)}...
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ==================== SIDEBAR ==================== */}
        <div className="space-y-6">
          {/* Actions */}
          <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6 space-y-3">
            <h2 className="text-lg font-semibold text-arc-text-1 mb-2">Actions</h2>

            <Link
              href={`/products/${product_id}/edit`}
              className="block w-full px-4 py-2 text-sm font-medium text-center text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors"
            >
              Edit Product
            </Link>

            {isTrackable && (
              <Link
                href={`/products/${product_id}/adjust`}
                className="block w-full px-4 py-2 text-sm font-medium text-center text-arc-text-1 bg-arc-bg-3 rounded-lg hover:bg-arc-bg-3/70 transition-colors"
              >
                Adjust Stock
              </Link>
            )}

            {product.status === 'active' && (
              <>
                {!confirmArchive ? (
                  <button
                    onClick={() => setConfirmArchive(true)}
                    disabled={acting}
                    className="w-full px-4 py-2 text-sm font-medium text-red-400 bg-red-500/10 rounded-lg hover:bg-red-500/20 transition-colors disabled:opacity-50"
                  >
                    Archive
                  </button>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs text-arc-text-3">Are you sure you want to archive this product?</p>
                    <div className="flex gap-2">
                      <button
                        onClick={handleArchive}
                        disabled={acting}
                        className="flex-1 px-3 py-1.5 text-sm font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
                      >
                        {acting ? 'Archiving...' : 'Yes, Archive'}
                      </button>
                      <button
                        onClick={() => setConfirmArchive(false)}
                        className="flex-1 px-3 py-1.5 text-sm text-arc-text-2 bg-arc-bg-3 rounded-lg hover:bg-arc-bg-3/70 transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {(product.status === 'archived' || product.status === 'inactive') && (
              <button
                onClick={handleReactivate}
                disabled={acting}
                className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
              >
                {acting ? 'Reactivating...' : 'Reactivate'}
              </button>
            )}
          </div>

          {/* Details */}
          <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6">
            <h2 className="text-lg font-semibold text-arc-text-1 mb-4">Details</h2>
            <div className="space-y-3">
              <div>
                <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-0.5">Product ID</p>
                <p className="text-sm text-arc-text-2 font-mono truncate" title={product.product_id}>
                  {product.product_id.slice(0, 12)}...
                </p>
              </div>
              <div>
                <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-0.5">Category</p>
                <p className="text-sm text-arc-text-1">{product.category_name || '\u2014'}</p>
              </div>
              <div>
                <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-0.5">Type</p>
                <p className="text-sm text-arc-text-1">{product.type.charAt(0).toUpperCase() + product.type.slice(1)}</p>
              </div>
              <div>
                <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-0.5">Unit of Measure</p>
                <p className="text-sm text-arc-text-1">{product.unit_of_measure}</p>
              </div>
              <div>
                <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-0.5">Created</p>
                <p className="text-sm text-arc-text-2">{product.created_at.slice(0, 10)}</p>
              </div>
              <div>
                <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-0.5">Updated</p>
                <p className="text-sm text-arc-text-2">{product.updated_at.slice(0, 10)}</p>
              </div>
            </div>
          </div>

          {/* Notes */}
          {product.notes && (
            <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6">
              <h2 className="text-lg font-semibold text-arc-text-1 mb-3">Notes</h2>
              <p className="text-sm text-arc-text-2 whitespace-pre-wrap">{product.notes}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
