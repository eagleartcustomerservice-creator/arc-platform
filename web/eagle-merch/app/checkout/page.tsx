'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { MerchHeader } from '../../components/MerchHeader';
import { MerchFooter } from '../../components/MerchFooter';
import { CheckoutForm, type CheckoutFormData } from '../../components/CheckoutForm';
import { OrderReview } from '../../components/OrderReview';
import { getCart, getCartCount, clearCart } from '../../lib/cart';
import type { CartItem } from '../../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export default function CheckoutPage() {
  const router = useRouter();
  const [items, setItems] = useState<CartItem[]>([]);
  const [cartCount, setCartCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profileValues, setProfileValues] = useState<Partial<CheckoutFormData> | undefined>(undefined);
  const [paymentTerms, setPaymentTerms] = useState<string>('pay_now');
  const [billingAddress, setBillingAddress] = useState<{ street: string; city: string; state: string; zip: string; country: string } | null>(null);

  // Use ref to expose form submit trigger from CheckoutForm
  const formRef = useRef<HTMLFormElement | null>(null);

  const refresh = useCallback(() => {
    setItems(getCart());
    setCartCount(getCartCount());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Auto-fill from profile if authenticated
  useEffect(() => {
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API}/eagle/merch/account/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        const p = data?.data ?? data;
        const addr = p.shipping_address_json
          ? typeof p.shipping_address_json === 'string'
            ? JSON.parse(p.shipping_address_json)
            : p.shipping_address_json
          : null;

        const vals: Partial<CheckoutFormData> = {};
        if (p.full_name) vals.name = p.full_name;
        if (p.email) vals.email = p.email;
        if (p.phone) vals.phone = p.phone;
        if (addr) {
          if (addr.street) vals.address = addr.street;
          if (addr.city) vals.city = addr.city;
          if (addr.state) vals.state = addr.state;
          if (addr.zip) vals.zip = addr.zip;
          if (addr.country) vals.country = addr.country;
        }
        if (Object.keys(vals).length > 0) setProfileValues(vals);

        // B2B fields
        if (p.payment_terms === 'net_30') setPaymentTerms('net_30');
        if (p.billing_address_json) {
          const bAddr = typeof p.billing_address_json === 'string'
            ? JSON.parse(p.billing_address_json)
            : p.billing_address_json;
          if (bAddr.street) setBillingAddress(bAddr);
        }
      })
      .catch(() => {
        // Ignore — no auto-fill
      });

    return () => { cancelled = true; };
  }, []);

  const [formData, setFormData] = useState<CheckoutFormData | null>(null);

  // When formData is set, trigger the API call
  useEffect(() => {
    if (!formData) return;

    let cancelled = false;
    setIsSubmitting(true);
    setError(null);

    const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;

    const payload = {
      customer: formData,
      items: items.map((i) => ({
        templateId: i.templateId,
        productName: i.productName,
        size: i.size,
        quantity: i.quantity,
        unitPriceCents: i.unitPriceCents,
        imageDataUrl: i.imageDataUrl,
        placementMode: i.placementMode,
      })),
      ...(paymentTerms === 'net_30' ? { paymentTerms: 'net_30' } : {}),
    };

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    fetch(`${API}/eagle/merch/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    })
      .then(async (res) => {
        if (cancelled) return;
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || data.reason || 'Failed to place order');
        }
        clearCart();
        router.push(`/order/${data.order_id}`);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
          setIsSubmitting(false);
          setFormData(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [formData, items, router]);

  function handleFormSubmit(data: CheckoutFormData) {
    setFormData(data);
  }

  const isEmpty = items.length === 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0F14]">
      <MerchHeader cartCount={cartCount} />

      <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex-1">
        {isEmpty ? (
          <div className="text-center py-20">
            <p className="text-arc-text-3 mb-4">Your cart is empty</p>
            <a
              href="/"
              className="inline-block px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors"
            >
              Browse Products
            </a>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Left: Shipping */}
            <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6">
              <h2 className="text-xl font-bold text-arc-text-1 mb-4">Shipping Information</h2>
              <CheckoutForm
                onSubmit={handleFormSubmit}
                isSubmitting={isSubmitting}
                initialValues={profileValues}
                ref={formRef}
              />
            </div>

            {/* Right: Order Summary */}
            <div>
              <h2 className="text-xl font-bold text-arc-text-1 mb-4">Order Summary</h2>
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-6">
                <OrderReview items={items} />

                {paymentTerms === 'net_30' && (
                  <div className="mt-3 flex items-center gap-2">
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-[#f77f00]/10 text-[#f77f00]">
                      Invoice Net 30
                    </span>
                  </div>
                )}

                {/* Billing Address (if exists) */}
                {billingAddress && (
                  <div className="mt-3 border-t border-arc-border-1 pt-3">
                    <p className="text-xs font-medium text-arc-text-3 mb-1">Billing Address</p>
                    <p className="text-sm text-arc-text-2">
                      {billingAddress.street}, {billingAddress.city}, {billingAddress.state} {billingAddress.zip}, {billingAddress.country}
                    </p>
                  </div>
                )}

                {error && (
                  <p className="text-red-500 text-sm mt-3">{error}</p>
                )}

                <button
                  type="button"
                  onClick={() => formRef.current?.requestSubmit()}
                  disabled={isSubmitting}
                  className="mt-4 w-full bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold py-3 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(247,127,0,0.2)]"
                >
                  {isSubmitting && (
                    <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  )}
                  {isSubmitting
                    ? 'Placing Order...'
                    : paymentTerms === 'net_30'
                      ? 'Place Order (Net 30 Invoice)'
                      : 'Place Order'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <MerchFooter />
    </div>
  );
}
