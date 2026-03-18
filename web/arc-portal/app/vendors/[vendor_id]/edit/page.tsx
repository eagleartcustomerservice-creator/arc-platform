'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useAuth } from '@arc/shared/hooks/useAuth';
import type { Vendor } from '@arc/shared/lib/types';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF'];

export default function EditVendorPage() {
  const params = useParams();
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const vendorId = params.vendor_id as string;

  const { data, isLoading, error: loadError } = useApi(
    () => (isAuthenticated && vendorId ? api.adminVendors.get(vendorId) : Promise.resolve(null)),
    [isAuthenticated, vendorId],
  );

  const vendor: Vendor | null = data?.data?.vendor ?? null;

  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateProvince, setStateProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState('');
  const [taxId, setTaxId] = useState('');
  const [paymentTermsDays, setPaymentTermsDays] = useState(30);
  const [currency, setCurrency] = useState('USD');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [populated, setPopulated] = useState(false);

  // Populate form when vendor loads
  useEffect(() => {
    if (vendor && !populated) {
      setName(vendor.name);
      setContactName(vendor.contact_name || '');
      setEmail(vendor.email || '');
      setPhone(vendor.phone || '');
      setWebsite(vendor.website || '');
      setAddressLine1(vendor.address_line1 || '');
      setAddressLine2(vendor.address_line2 || '');
      setCity(vendor.city || '');
      setStateProvince(vendor.state_province || '');
      setPostalCode(vendor.postal_code || '');
      setCountry(vendor.country || '');
      setTaxId(vendor.tax_id || '');
      setPaymentTermsDays(vendor.payment_terms_days);
      setCurrency(vendor.currency.toUpperCase());
      setNotes(vendor.notes || '');
      setPopulated(true);
    }
  }, [vendor, populated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Vendor name is required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        name: name.trim(),
        contact_name: contactName.trim() || null,
        email: email.trim() || null,
        phone: phone.trim() || null,
        website: website.trim() || null,
        address_line1: addressLine1.trim() || null,
        address_line2: addressLine2.trim() || null,
        city: city.trim() || null,
        state_province: stateProvince.trim() || null,
        postal_code: postalCode.trim() || null,
        country: country.trim() || null,
        tax_id: taxId.trim() || null,
        payment_terms_days: paymentTermsDays,
        currency: currency.toLowerCase(),
        notes: notes.trim() || null,
      };

      await api.adminVendors.update(vendorId, body as Parameters<typeof api.adminVendors.update>[1]);
      router.push(`/vendors/${vendorId}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update vendor');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]';
  const labelCls = 'block text-sm font-medium text-arc-text-2 mb-1';

  return (
    <div className="p-8 max-w-3xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/vendors" className="hover:text-arc-text-1 transition-colors">
          Vendors
        </Link>
        <span>/</span>
        <Link href={`/vendors/${vendorId}`} className="hover:text-arc-text-1 transition-colors">
          {vendor?.name || 'Vendor'}
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">Edit</span>
      </nav>

      <h1 className="text-2xl font-bold text-arc-text-1 mb-6">Edit Vendor</h1>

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

      {!isLoading && !authLoading && vendor && (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Basic Info */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Basic Information</h2>

            <div>
              <label className={labelCls}>
                Vendor Name <span className="text-red-400">*</span>
              </label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Supplies" className={inputCls} required />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Contact Name</label>
                <input type="text" value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="John Smith" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Email</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vendor@example.com" className={inputCls} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Phone</label>
                <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 (555) 123-4567" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Website</label>
                <input type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://example.com" className={inputCls} />
              </div>
            </div>
          </div>

          {/* Address */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Address</h2>

            <div>
              <label className={labelCls}>Address Line 1</label>
              <input type="text" value={addressLine1} onChange={(e) => setAddressLine1(e.target.value)} placeholder="123 Main Street" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Address Line 2</label>
              <input type="text" value={addressLine2} onChange={(e) => setAddressLine2(e.target.value)} placeholder="Suite 100" className={inputCls} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <label className={labelCls}>City</label>
                <input type="text" value={city} onChange={(e) => setCity(e.target.value)} placeholder="New York" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>State / Province</label>
                <input type="text" value={stateProvince} onChange={(e) => setStateProvince(e.target.value)} placeholder="NY" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Postal Code</label>
                <input type="text" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} placeholder="10001" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Country</label>
                <input type="text" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="US" className={inputCls} />
              </div>
            </div>
          </div>

          {/* Payment & Tax */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6 space-y-4">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Payment & Tax</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={labelCls}>Payment Terms (days)</label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={paymentTermsDays}
                  onChange={(e) => setPaymentTermsDays(Number(e.target.value))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Currency</label>
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={inputCls}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Tax ID</label>
                <input type="text" value={taxId} onChange={(e) => setTaxId(e.target.value)} placeholder="EIN / VAT number" className={inputCls} />
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-6">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-2">Notes</h2>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Internal notes about this vendor..."
              rows={4}
              className={`${inputCls} resize-none`}
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3">
            <Link href={`/vendors/${vendorId}`} className="px-4 py-2 text-sm font-medium text-arc-text-3 hover:text-arc-text-1 transition-colors">
              Cancel
            </Link>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
