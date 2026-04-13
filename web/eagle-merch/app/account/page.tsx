'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';
import { MerchHeader } from '../../components/MerchHeader';
import { MerchFooter } from '../../components/MerchFooter';
import { AccountNav } from '../../components/AccountNav';
import { getCartCount } from '../../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const INPUT_CLS =
  'rounded-lg border border-arc-border-1 bg-arc-bg-3 text-arc-text-1 px-3 py-2.5 text-sm focus:border-[#f77f00] focus:ring-1 focus:ring-[#f77f00] outline-none w-full';
const LABEL_CLS = 'text-sm font-medium text-arc-text-2 mb-1.5';

interface Profile {
  full_name: string;
  phone: string;
  shipping_address_json: {
    street: string;
    city: string;
    state: string;
    zip: string;
    country: string;
  } | null;
  org_name?: string;
  tax_id?: string;
  billing_address_json?: {
    street: string;
    city: string;
    state: string;
    zip: string;
    country: string;
  } | null;
  payment_terms?: string;
}

export default function AccountProfilePage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [cartCount, setCartCount] = useState(0);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [zip, setZip] = useState('');
  const [country, setCountry] = useState('US');

  // Organization fields
  const [orgName, setOrgName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [billStreet, setBillStreet] = useState('');
  const [billCity, setBillCity] = useState('');
  const [billState, setBillState] = useState('');
  const [billZip, setBillZip] = useState('');
  const [billCountry, setBillCountry] = useState('US');
  const [paymentTerms, setPaymentTerms] = useState<'pay_now' | 'net_30'>('pay_now');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setCartCount(getCartCount());
  }, []);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, router]);

  // Fetch profile
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API}/eagle/merch/account/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load profile');
        const data = await res.json();
        if (cancelled) return;
        const p: Profile = data?.data ?? data;
        setFullName(p.full_name ?? '');
        setPhone(p.phone ?? '');
        if (p.shipping_address_json) {
          const addr = typeof p.shipping_address_json === 'string'
            ? JSON.parse(p.shipping_address_json)
            : p.shipping_address_json;
          setStreet(addr.street ?? '');
          setCity(addr.city ?? '');
          setState(addr.state ?? '');
          setZip(addr.zip ?? '');
          setCountry(addr.country ?? 'US');
        }
        // Organization fields
        setOrgName(p.org_name ?? '');
        setTaxId(p.tax_id ?? '');
        setPaymentTerms(p.payment_terms === 'net_30' ? 'net_30' : 'pay_now');
        if (p.billing_address_json) {
          const bAddr = typeof p.billing_address_json === 'string'
            ? JSON.parse(p.billing_address_json)
            : p.billing_address_json;
          setBillStreet(bAddr.street ?? '');
          setBillCity(bAddr.city ?? '');
          setBillState(bAddr.state ?? '');
          setBillZip(bAddr.zip ?? '');
          setBillCountry(bAddr.country ?? 'US');
        }
      })
      .catch(() => {
        // Profile may not exist yet — leave defaults
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [authLoading, isAuthenticated]);

  const handleSave = useCallback(async () => {
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    setSaving(true);
    try {
      const res = await fetch(`${API}/eagle/merch/account/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          full_name: fullName,
          phone,
          shipping_address_json: { street, city, state, zip, country },
          org_name: orgName || undefined,
          tax_id: taxId || undefined,
          billing_address_json: billStreet
            ? { street: billStreet, city: billCity, state: billState, zip: billZip, country: billCountry }
            : undefined,
          payment_terms: paymentTerms,
        }),
      });
      if (!res.ok) throw new Error('Failed to save profile');
      setToast('Profile saved!');
      setTimeout(() => setToast(null), 2500);
    } catch {
      setToast('Error saving profile');
      setTimeout(() => setToast(null), 2500);
    } finally {
      setSaving(false);
    }
  }, [fullName, phone, street, city, state, zip, country, orgName, taxId, billStreet, billCity, billState, billZip, billCountry, paymentTerms]);

  if (authLoading || (!isAuthenticated && !authLoading)) {
    return (
      <div className="min-h-screen flex flex-col bg-[#0E0F14]">
        <MerchHeader cartCount={cartCount} />
        <div className="flex-1 flex items-center justify-center">
          <div className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin" role="status" aria-label="Loading" />
        </div>
        <MerchFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0F14]">
      <MerchHeader cartCount={cartCount} />

      {/* Toast */}
      {toast && (
        <div className="fixed top-20 right-4 z-50 bg-arc-bg-1 border border-arc-border-1 shadow-lg rounded-xl px-5 py-3 text-sm font-medium text-arc-text-1 animate-fade-in">
          {toast}
        </div>
      )}

      <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <h1 className="text-2xl font-bold text-arc-text-1 mb-6">My Account</h1>
        <AccountNav activeTab="profile" />

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin" />
          </div>
        ) : (
          <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-5 space-y-5">
            {/* Full Name */}
            <div className="flex flex-col">
              <label className={LABEL_CLS}>Full Name</label>
              <input
                type="text"
                className={INPUT_CLS}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Doe"
              />
            </div>

            {/* Phone */}
            <div className="flex flex-col">
              <label className={LABEL_CLS}>Phone</label>
              <input
                type="tel"
                className={INPUT_CLS}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
              />
            </div>

            {/* Shipping Address */}
            <h2 className="text-lg font-semibold text-arc-text-1 pt-2">Shipping Address</h2>

            <div className="flex flex-col">
              <label className={LABEL_CLS}>Street Address</label>
              <input
                type="text"
                className={INPUT_CLS}
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="123 Main Street"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col">
                <label className={LABEL_CLS}>City</label>
                <input
                  type="text"
                  className={INPUT_CLS}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="New York"
                />
              </div>
              <div className="flex flex-col">
                <label className={LABEL_CLS}>State / Province</label>
                <input
                  type="text"
                  className={INPUT_CLS}
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder="NY"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col">
                <label className={LABEL_CLS}>ZIP / Postal Code</label>
                <input
                  type="text"
                  className={INPUT_CLS}
                  value={zip}
                  onChange={(e) => setZip(e.target.value)}
                  placeholder="10001"
                />
              </div>
              <div className="flex flex-col">
                <label className={LABEL_CLS}>Country</label>
                <select
                  className={INPUT_CLS}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                >
                  <option value="US">United States</option>
                  <option value="CA">Canada</option>
                  <option value="GB">United Kingdom</option>
                  <option value="AU">Australia</option>
                  <option value="DE">Germany</option>
                  <option value="FR">France</option>
                  <option value="JP">Japan</option>
                  <option value="MX">Mexico</option>
                </select>
              </div>
            </div>

            {/* Organization */}
            <h2 className="text-lg font-semibold text-arc-text-1 pt-4">Organization</h2>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col">
                <label className={LABEL_CLS}>Organization Name</label>
                <input
                  type="text"
                  className={INPUT_CLS}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="Acme Corp"
                />
              </div>
              <div className="flex flex-col">
                <label className={LABEL_CLS}>Tax ID (optional)</label>
                <input
                  type="text"
                  className={INPUT_CLS}
                  value={taxId}
                  onChange={(e) => setTaxId(e.target.value)}
                  placeholder="XX-XXXXXXX"
                />
              </div>
            </div>

            {/* Billing Address */}
            <h3 className="text-sm font-semibold text-arc-text-2 pt-2">Billing Address</h3>

            <div className="flex flex-col">
              <label className={LABEL_CLS}>Street Address</label>
              <input
                type="text"
                className={INPUT_CLS}
                value={billStreet}
                onChange={(e) => setBillStreet(e.target.value)}
                placeholder="456 Business Ave"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col">
                <label className={LABEL_CLS}>City</label>
                <input
                  type="text"
                  className={INPUT_CLS}
                  value={billCity}
                  onChange={(e) => setBillCity(e.target.value)}
                  placeholder="New York"
                />
              </div>
              <div className="flex flex-col">
                <label className={LABEL_CLS}>State / Province</label>
                <input
                  type="text"
                  className={INPUT_CLS}
                  value={billState}
                  onChange={(e) => setBillState(e.target.value)}
                  placeholder="NY"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col">
                <label className={LABEL_CLS}>ZIP / Postal Code</label>
                <input
                  type="text"
                  className={INPUT_CLS}
                  value={billZip}
                  onChange={(e) => setBillZip(e.target.value)}
                  placeholder="10001"
                />
              </div>
              <div className="flex flex-col">
                <label className={LABEL_CLS}>Country</label>
                <select
                  className={INPUT_CLS}
                  value={billCountry}
                  onChange={(e) => setBillCountry(e.target.value)}
                >
                  <option value="US">United States</option>
                  <option value="CA">Canada</option>
                  <option value="GB">United Kingdom</option>
                  <option value="AU">Australia</option>
                  <option value="DE">Germany</option>
                  <option value="FR">France</option>
                  <option value="JP">Japan</option>
                  <option value="MX">Mexico</option>
                </select>
              </div>
            </div>

            {/* Payment Terms */}
            <h3 className="text-sm font-semibold text-arc-text-2 pt-2">Payment Terms</h3>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="paymentTerms"
                  value="pay_now"
                  checked={paymentTerms === 'pay_now'}
                  onChange={() => setPaymentTerms('pay_now')}
                  className="w-4 h-4 text-[#f77f00] focus:ring-[#f77f00] border-arc-border-1"
                />
                <span className="text-sm text-arc-text-1">Pay Now</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="paymentTerms"
                  value="net_30"
                  checked={paymentTerms === 'net_30'}
                  onChange={() => setPaymentTerms('net_30')}
                  className="w-4 h-4 text-[#f77f00] focus:ring-[#f77f00] border-arc-border-1"
                />
                <span className="text-sm text-arc-text-1">Net 30 Invoice</span>
              </label>
            </div>

            {/* Save */}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="mt-4 px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(247,127,0,0.2)]"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        )}
      </div>

      <MerchFooter />
    </div>
  );
}
