'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@arc/shared/lib/api-client';

export default function NewCustomerPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [accountType, setAccountType] = useState<'person' | 'org'>('org');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [website, setWebsite] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [paymentTerms, setPaymentTerms] = useState(30);
  const [creditLimit, setCreditLimit] = useState('');
  const [taxId, setTaxId] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateProvince, setStateProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState('US');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await api.adminCustomers.create({
        account_type: accountType,
        name: name.trim(),
        default_email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        website: website.trim() || undefined,
        currency: currency.toUpperCase(),
        payment_terms_days: paymentTerms,
        credit_limit_cents: creditLimit ? Math.round(parseFloat(creditLimit) * 100) : undefined,
        tax_id: taxId.trim() || undefined,
        address_line1: addressLine1.trim() || undefined,
        address_line2: addressLine2.trim() || undefined,
        city: city.trim() || undefined,
        state_province: stateProvince.trim() || undefined,
        postal_code: postalCode.trim() || undefined,
        country: country.trim() || undefined,
      });

      if (res.data?.account?.account_id) {
        router.push(`/customers/${res.data.account.account_id}`);
      } else {
        router.push('/customers');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create customer');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-3xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/customers" className="hover:text-arc-text-1 transition-colors">
          Customers
        </Link>
        <span>/</span>
        <span className="text-arc-text-1">New Customer</span>
      </nav>

      <h1 className="text-3xl font-bold text-arc-text-1 mb-2">New Customer</h1>
      <p className="text-arc-text-2 mb-8">Create a new billing account</p>

      {error && (
        <div className="mb-6 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-sm text-red-400">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Account Type */}
        <div>
          <label className="block text-xs font-medium text-arc-text-3 mb-2">Account Type</label>
          <div className="flex gap-2">
            {(['org', 'person'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setAccountType(t)}
                className={`px-4 py-2 text-sm font-medium rounded-lg border transition-colors ${
                  accountType === t
                    ? 'bg-[#b17ce3]/15 border-[#b17ce3] text-[#b17ce3]'
                    : 'bg-arc-bg-3 border-arc-border-1 text-arc-text-2 hover:border-arc-border-2'
                }`}
              >
                {t === 'org' ? 'Organization' : 'Individual'}
              </button>
            ))}
          </div>
        </div>

        {/* Basic Info */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1">Basic Information</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-arc-text-3 mb-1">
                {accountType === 'org' ? 'Company Name' : 'Full Name'} *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={accountType === 'org' ? 'Acme Corporation' : 'Jane Smith'}
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="billing@example.com"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Website</label>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>
          </div>
        </div>

        {/* Address */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1">Address</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Address Line 1</label>
              <input
                type="text"
                value={addressLine1}
                onChange={(e) => setAddressLine1(e.target.value)}
                placeholder="123 Main Street"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Address Line 2</label>
              <input
                type="text"
                value={addressLine2}
                onChange={(e) => setAddressLine2(e.target.value)}
                placeholder="Suite 100"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="New York"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">State / Province</label>
              <input
                type="text"
                value={stateProvince}
                onChange={(e) => setStateProvince(e.target.value)}
                placeholder="NY"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Postal Code</label>
              <input
                type="text"
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                placeholder="10001"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Country</label>
              <input
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="US"
                maxLength={2}
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>
          </div>
        </div>

        {/* Billing Settings */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1">Billing Settings</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 focus:outline-none focus:border-[#b17ce3]"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="CAD">CAD</option>
                <option value="AUD">AUD</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Payment Terms (days)</label>
              <input
                type="number"
                min={0}
                max={365}
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(parseInt(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Credit Limit ($)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={creditLimit}
                onChange={(e) => setCreditLimit(e.target.value)}
                placeholder="No limit"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-arc-text-3 mb-1">Tax ID</label>
              <input
                type="text"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="XX-XXXXXXX"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-[#b17ce3]"
              />
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3">
          <Link
            href="/customers"
            className="px-4 py-2 text-sm font-medium text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={!name.trim() || submitting}
            className="px-5 py-2 text-sm font-medium text-arc-bg-1 bg-[#b17ce3] rounded-lg hover:bg-[#9d4edd] transition-colors disabled:opacity-50 flex items-center gap-1.5"
          >
            {submitting ? 'Creating...' : 'Create Customer'}
          </button>
        </div>
      </form>
    </div>
  );
}
