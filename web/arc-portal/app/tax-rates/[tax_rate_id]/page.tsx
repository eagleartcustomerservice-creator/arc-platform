'use client';

import { useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';

interface TaxRate {
  tax_rate_id: string;
  name: string;
  rate_bps: number;
  country: string | null;
  region: string | null;
  description: string | null;
  is_active: boolean | number;
  created_at: string;
  updated_at: string;
}

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-full ${
      active
        ? 'bg-emerald-500/10 text-emerald-400'
        : 'bg-arc-bg-3 text-arc-text-3'
    }`}>
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

export default function TaxRateDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const taxRateId = params.tax_rate_id as string;

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [rateBps, setRateBps] = useState(0);
  const [country, setCountry] = useState('');
  const [region, setRegion] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [formDirty, setFormDirty] = useState(false);

  const { data, isLoading, error, refetch } = useApi(
    () => {
      if (!isAuthenticated || !taxRateId) return Promise.resolve(null);
      return api.adminTaxRates.get(taxRateId);
    },
    [isAuthenticated, taxRateId],
  );

  const taxRate: TaxRate | null = data?.data?.tax_rate ?? null;

  // Populate form when data loads
  const populateForm = useCallback((tr: TaxRate) => {
    setName(tr.name);
    setRateBps(tr.rate_bps);
    setCountry(tr.country || '');
    setRegion(tr.region || '');
    setDescription(tr.description || '');
    setIsActive(!!tr.is_active);
    setFormDirty(false);
  }, []);

  // One-time population
  const [populated, setPopulated] = useState(false);
  if (taxRate && !populated) {
    populateForm(taxRate);
    setPopulated(true);
  }

  const markDirty = () => { if (!formDirty) setFormDirty(true); };

  const formatRate = (bps: number) => `${(bps / 100).toFixed(2)}%`;

  const handleSave = async () => {
    setActionLoading('Save');
    setActionMessage(null);
    try {
      await api.adminTaxRates.update(taxRateId, {
        name: name.trim(),
        rate_bps: rateBps,
        country: country.trim(),
        region: region.trim() || undefined,
        description: description.trim() || undefined,
        is_active: isActive,
      });
      setActionMessage({ type: 'success', text: 'Tax rate updated successfully.' });
      setFormDirty(false);
      refetch();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : 'Save failed' });
    } finally {
      setActionLoading(null);
    }
  };

  const handleDeactivate = async () => {
    setActionLoading('Deactivate');
    setActionMessage(null);
    try {
      await api.adminTaxRates.update(taxRateId, { is_active: false });
      setActionMessage({ type: 'success', text: 'Tax rate deactivated.' });
      setIsActive(false);
      refetch();
    } catch (err: unknown) {
      setActionMessage({ type: 'error', text: err instanceof Error ? err.message : 'Deactivate failed' });
    } finally {
      setActionLoading(null);
    }
  };

  const inputClass =
    'bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#b17ce3]';

  return (
    <div className="p-8 max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/tax-rates" className="hover:text-arc-text-1 transition-colors">
          Tax Rates
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">
          {taxRate?.name || 'Tax Rate'}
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

      {!isLoading && !authLoading && !error && taxRate && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main Content -- 2 cols */}
          <div className="lg:col-span-2 space-y-6">
            {/* Header */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
              <div className="flex items-center gap-3 mb-1">
                <h1 className="text-2xl font-bold text-arc-text-1">{taxRate.name}</h1>
                <StatusBadge active={!!taxRate.is_active} />
              </div>
              <p className="text-sm text-arc-text-3">
                {formatRate(taxRate.rate_bps)} &middot; {taxRate.country}{taxRate.region ? ` / ${taxRate.region}` : ''}
              </p>
            </div>

            {/* Edit Form */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
              <h2 className="text-sm font-semibold text-arc-text-1">Edit Tax Rate</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-arc-text-3 mb-1.5">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => { setName(e.target.value); markDirty(); }}
                    className={`w-full ${inputClass}`}
                    placeholder="e.g. US Sales Tax"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-arc-text-3 mb-1.5">
                    Rate (%)
                  </label>
                  <input
                    type="number"
                    value={(rateBps / 100).toFixed(2)}
                    onChange={(e) => { setRateBps(Math.round(Number(e.target.value) * 100)); markDirty(); }}
                    step="0.01"
                    min={0}
                    className={`w-full ${inputClass}`}
                    placeholder="e.g. 8.50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-arc-text-3 mb-1.5">Country</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => { setCountry(e.target.value); markDirty(); }}
                    className={`w-full ${inputClass}`}
                    placeholder="e.g. US"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-arc-text-3 mb-1.5">Region</label>
                  <input
                    type="text"
                    value={region}
                    onChange={(e) => { setRegion(e.target.value); markDirty(); }}
                    className={`w-full ${inputClass}`}
                    placeholder="e.g. CA (optional)"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-arc-text-3 mb-1.5">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => { setDescription(e.target.value); markDirty(); }}
                  rows={3}
                  className={`w-full resize-none ${inputClass}`}
                  placeholder="Optional description..."
                />
              </div>

              <div className="flex items-center gap-3">
                <label className="text-xs font-medium text-arc-text-3">Active</label>
                <button
                  type="button"
                  onClick={() => { setIsActive(!isActive); markDirty(); }}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    isActive ? 'bg-emerald-500' : 'bg-arc-bg-3'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      isActive ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Sidebar -- 1 col */}
          <div className="space-y-6">
            {/* Actions */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-4">Actions</h3>
              <div className="space-y-3">
                <button
                  onClick={handleSave}
                  disabled={!!actionLoading || !formDirty}
                  className="w-full px-4 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
                >
                  {actionLoading === 'Save' ? 'Saving...' : 'Save Changes'}
                </button>

                {taxRate.is_active && (
                  <button
                    onClick={handleDeactivate}
                    disabled={!!actionLoading}
                    className="w-full px-4 py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors disabled:opacity-50"
                  >
                    {actionLoading === 'Deactivate' ? 'Deactivating...' : 'Deactivate'}
                  </button>
                )}
              </div>
            </div>

            {/* Details */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Details</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Tax Rate ID</span>
                  <span className="text-xs font-mono text-arc-text-3">{taxRate.tax_rate_id.slice(0, 12)}...</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Rate (bps)</span>
                  <span className="text-arc-text-1">{taxRate.rate_bps}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Created</span>
                  <span className="text-arc-text-1">{new Date(taxRate.created_at).toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-3">Updated</span>
                  <span className="text-arc-text-1">{new Date(taxRate.updated_at).toLocaleDateString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {!isLoading && !authLoading && !error && !taxRate && (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-arc-text-3">Tax rate not found.</p>
          <Link href="/tax-rates" className="text-sm text-[#b17ce3] hover:text-[#9d4edd] mt-2 inline-block">
            Back to Tax Rates
          </Link>
        </div>
      )}
    </div>
  );
}
