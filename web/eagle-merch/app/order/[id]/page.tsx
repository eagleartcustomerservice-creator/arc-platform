'use client';

import { useState, useEffect, use } from 'react';
import { MerchHeader } from '../../../components/MerchHeader';
import { MerchFooter } from '../../../components/MerchFooter';
import { getCartCount } from '../../../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface OrderItem {
  product_name: string;
  size: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

interface Order {
  order_id: string;
  status: string;
  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    zip: string;
    country: string;
  };
  items: OrderItem[];
  subtotal_cents: number;
  total_cents: number;
  created_at: string;
}

function fmt(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function OrderConfirmationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cartCount, setCartCount] = useState(0);

  useEffect(() => {
    setCartCount(getCartCount());
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetch(`${API}/eagle/merch/orders/${id}`)
      .then(async (res) => {
        if (cancelled) return;
        if (!res.ok) throw new Error('Order not found');
        const data = await res.json();
        setOrder(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load order');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [id]);

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0F14]">
      <MerchHeader cartCount={cartCount} />

      <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex-1">
        {loading && (
          <div className="text-center py-20">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-arc-border-1 border-t-[#f77f00]" />
            <p className="text-arc-text-3 mt-4">Loading order...</p>
          </div>
        )}

        {error && (
          <div className="text-center py-20">
            <p className="text-red-500 mb-4">{error}</p>
            <a
              href="/"
              className="inline-block px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors"
            >
              Browse Products
            </a>
          </div>
        )}

        {order && (
          <div className="space-y-6">
            {/* Confirmation header */}
            <div className="text-center">
              {/* Green circle check */}
              <svg
                className="mx-auto mb-3"
                width="48"
                height="48"
                viewBox="0 0 48 48"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="24" cy="24" r="24" fill="#22c55e" />
                <path
                  d="M14 24l7 7 13-13"
                  stroke="#ffffff"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <h1 className="text-2xl font-bold text-arc-text-1">Order Confirmed!</h1>
              <p className="text-xl font-mono text-[#f77f00] mt-1">{order.order_id}</p>
              <p className="text-arc-text-3 mt-1">
                We&apos;ll send updates to {order.customer.email}
              </p>
            </div>

            <hr className="border-arc-border-1" />

            {/* Items list */}
            <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-5 space-y-3">
              {order.items.map((item, idx) => (
                <div key={idx} className="flex justify-between text-sm">
                  <div>
                    <span className="font-medium text-arc-text-1">{item.product_name}</span>
                    <span className="text-arc-text-3 ml-2">({item.size})</span>
                    <span className="text-arc-text-3 ml-2">
                      {item.quantity} &times; {fmt(item.unit_price_cents)}
                    </span>
                  </div>
                  <span className="font-medium text-[#f77f00] font-mono">{fmt(item.line_total_cents)}</span>
                </div>
              ))}
            </div>

            {/* Shipping address */}
            <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-5">
              <h3 className="text-xs uppercase tracking-wider text-arc-text-3 mb-2">Shipping Address</h3>
              <p className="text-sm text-arc-text-2">
                {order.customer.name}<br />
                {order.customer.address}<br />
                {order.customer.city}, {order.customer.state} {order.customer.zip}<br />
                {order.customer.country}
              </p>
            </div>

            {/* Totals */}
            <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-5 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-arc-text-3">Subtotal</span>
                <span className="text-arc-text-1">{fmt(order.subtotal_cents)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-arc-text-3">Shipping</span>
                <span className="text-arc-text-3">Free</span>
              </div>
              <div className="flex justify-between text-lg font-bold pt-3 border-t border-arc-border-1">
                <span className="text-arc-text-1">Total</span>
                <span className="text-[#f77f00]">{fmt(order.total_cents)}</span>
              </div>
            </div>

            <hr className="border-arc-border-1" />

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <a
                href="/"
                className="flex-1 py-3 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold text-center transition-colors shadow-[0_0_20px_rgba(247,127,0,0.2)]"
              >
                Design Another
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-3 rounded-xl border border-arc-border-2 text-arc-text-2 font-semibold text-center hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
              >
                Print Receipt
              </button>
            </div>
          </div>
        )}
      </div>

      <MerchFooter />
    </div>
  );
}
