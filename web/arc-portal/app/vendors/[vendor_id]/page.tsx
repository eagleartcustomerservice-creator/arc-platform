'use client';

import { useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Vendor } from '@arc/shared/lib/types';

function StatusBadge({ status }: { status: Vendor['status'] }) {
  const styles: Record<string, string> = {
    active: 'bg-emerald-500/10 text-emerald-400',
    inactive: 'bg-arc-bg-3 text-arc-text-3',
  };

  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${styles[status] || styles.active}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function VendorDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const vendorId = params.vendor_id as string;

  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showDeactivateConfirm, setShowDeactivateConfirm] = useState(false);

  const { data, isLoading, error, refetch } = useApi(
    () => (isAuthenticated && vendorId ? api.adminVendors.get(vendorId) : Promise.resolve(null)),
    [isAuthenticated, vendorId],
  );

  const vendor: Vendor | null = data?.data?.vendor ?? null;

  const handleDeactivate = useCallback(async () => {
    setActionLoading(true);
    setActionMessage(null);
    try {
      await api.adminVendors.deactivate(vendorId);
      setActionMessage({ type: 'success', text: 'Vendor deactivated successfully.' });
      setShowDeactivateConfirm(false);
      refetch();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to deactivate vendor' });
    } finally {
      setActionLoading(false);
    }
  }, [vendorId, refetch]);

  const handleReactivate = useCallback(async () => {
    setActionLoading(true);
    setActionMessage(null);
    try {
      await api.adminVendors.update(vendorId, { status: 'active' });
      setActionMessage({ type: 'success', text: 'Vendor reactivated successfully.' });
      refetch();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to reactivate vendor' });
    } finally {
      setActionLoading(false);
    }
  }, [vendorId, refetch]);

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/vendors" className="hover:text-arc-text-1 transition-colors">
          Vendors
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">
          {vendor?.name || 'Vendor'}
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

      {!isLoading && !authLoading && !error && vendor && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content -- 2 cols */}
          <div className="lg:col-span-2 space-y-6">
            {/* Vendor Header */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h1 className="text-2xl font-bold text-arc-text-1">
                      {vendor.name}
                    </h1>
                    <StatusBadge status={vendor.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-arc-text-3">
                    {vendor.contact_name && <span>{vendor.contact_name}</span>}
                    {vendor.email && <span>{vendor.email}</span>}
                    {vendor.phone && <span>{vendor.phone}</span>}
                  </div>
                </div>
                <Link
                  href={`/vendors/${vendorId}/edit`}
                  className="px-4 py-2 text-sm font-medium text-[#b17ce3] border border-[#b17ce3]/30 rounded-lg hover:bg-[#b17ce3]/10 transition-colors flex items-center gap-1.5"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                  Edit
                </Link>
              </div>
            </div>

            {/* Contact Information */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Contact Information</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-arc-text-3">Contact Name</span>
                  <p className="text-arc-text-1 mt-0.5">{vendor.contact_name || '--'}</p>
                </div>
                <div>
                  <span className="text-arc-text-3">Email</span>
                  <p className="text-arc-text-1 mt-0.5">
                    {vendor.email ? (
                      <a href={`mailto:${vendor.email}`} className="text-[#b17ce3] hover:text-[#9d4edd] transition-colors">
                        {vendor.email}
                      </a>
                    ) : '--'}
                  </p>
                </div>
                <div>
                  <span className="text-arc-text-3">Phone</span>
                  <p className="text-arc-text-1 mt-0.5">{vendor.phone || '--'}</p>
                </div>
                <div>
                  <span className="text-arc-text-3">Website</span>
                  <p className="text-arc-text-1 mt-0.5">
                    {vendor.website ? (
                      <a href={vendor.website} target="_blank" rel="noopener noreferrer" className="text-[#b17ce3] hover:text-[#9d4edd] transition-colors">
                        {vendor.website}
                      </a>
                    ) : '--'}
                  </p>
                </div>
              </div>
            </div>

            {/* Address */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Address</h2>
              {vendor.address_line1 || vendor.city || vendor.country ? (
                <div className="text-sm text-arc-text-1 space-y-0.5">
                  {vendor.address_line1 && <p>{vendor.address_line1}</p>}
                  {vendor.address_line2 && <p>{vendor.address_line2}</p>}
                  <p>
                    {[vendor.city, vendor.state_province, vendor.postal_code].filter(Boolean).join(', ')}
                  </p>
                  {vendor.country && <p>{vendor.country}</p>}
                </div>
              ) : (
                <p className="text-sm text-arc-text-3">No address on file</p>
              )}
            </div>

            {/* Notes */}
            {vendor.notes && (
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
                <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Notes</h2>
                <p className="text-sm text-arc-text-2 whitespace-pre-wrap">{vendor.notes}</p>
              </div>
            )}
          </div>

          {/* Sidebar -- 1 col */}
          <div className="space-y-6">
            {/* Actions */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Actions</h3>
              <div className="space-y-3">
                {vendor.status === 'active' && !showDeactivateConfirm && (
                  <button
                    onClick={() => setShowDeactivateConfirm(true)}
                    disabled={actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                  >
                    Deactivate Vendor
                  </button>
                )}

                {showDeactivateConfirm && (
                  <div className="space-y-2">
                    <p className="text-xs text-arc-text-3">Are you sure you want to deactivate this vendor?</p>
                    <div className="flex gap-2">
                      <button
                        onClick={handleDeactivate}
                        disabled={actionLoading}
                        className="flex-1 px-3 py-1.5 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                      >
                        {actionLoading ? 'Deactivating...' : 'Confirm'}
                      </button>
                      <button
                        onClick={() => setShowDeactivateConfirm(false)}
                        className="px-3 py-1.5 text-sm text-arc-text-3 hover:text-arc-text-1 transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {vendor.status === 'inactive' && (
                  <button
                    onClick={handleReactivate}
                    disabled={actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                  >
                    {actionLoading ? 'Reactivating...' : 'Reactivate Vendor'}
                  </button>
                )}
              </div>
            </div>

            {/* Details */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Vendor ID</span>
                  <span className="text-xs font-mono text-arc-text-3">{vendor.vendor_id.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Payment Terms</span>
                  <span className="text-arc-text-1">{vendor.payment_terms_days} days</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Currency</span>
                  <span className="text-arc-text-1">{vendor.currency.toUpperCase()}</span>
                </div>
                {vendor.tax_id && (
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Tax ID</span>
                    <span className="text-xs font-mono text-arc-text-1">{vendor.tax_id}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Created</span>
                  <span className="text-arc-text-1">{new Date(vendor.created_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Updated</span>
                  <span className="text-arc-text-1">{new Date(vendor.updated_at).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {!isLoading && !authLoading && !error && !vendor && (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-arc-text-3">Vendor not found.</p>
          <Link href="/vendors" className="text-sm text-[#b17ce3] hover:text-[#9d4edd] mt-2 inline-block">
            Back to Vendors
          </Link>
        </div>
      )}
    </div>
  );
}
