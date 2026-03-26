'use client';

import { useState, useEffect, useCallback, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import useAuth from '@arc/shared/hooks/useAuth';
import { MerchHeader } from '../../../../components/MerchHeader';
import { MerchFooter } from '../../../../components/MerchFooter';
import { AccountNav } from '../../../../components/AccountNav';
import { OrderTimeline } from '../../../../components/OrderTimeline';
import { addToCart, getCartCount } from '../../../../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface JobStatus {
  jobId: string;
  state: string;
}

interface OrderItem {
  template_id?: string;
  product_name: string;
  size: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
  job_statuses?: JobStatus[];
}

interface OrderDetail {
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
  shipping_cents?: number;
  total_cents: number;
  created_at: string;
}

function fmt(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCartCount(getCartCount());
  }, []);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, router]);

  // Fetch order detail
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API}/eagle/merch/orders/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Order not found');
        const data = await res.json();
        if (!cancelled) setOrder(data?.data ?? data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load order');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [id, authLoading, isAuthenticated]);

  // Reorder — add all items back to cart
  const handleReorder = useCallback(() => {
    if (!order) return;
    for (const item of order.items) {
      addToCart({
        templateId: item.template_id ?? '',
        productName: item.product_name,
        size: item.size,
        quantity: item.quantity,
        unitPriceCents: item.unit_price_cents,
        imageDataUrl: null,
        placementMode: 'fit',
        addedAt: new Date().toISOString(),
      });
    }
    setCartCount(getCartCount());
    router.push('/cart');
  }, [order, router]);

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

      <div className="max-w-2xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <h1 className="text-2xl font-bold text-arc-text-1 mb-6">My Account</h1>
        <AccountNav activeTab="orders" />

        {loading && (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin" />
          </div>
        )}

        {error && (
          <div className="text-center py-12">
            <p className="text-red-500 mb-4">{error}</p>
            <Link href="/account/orders" className="text-sm font-medium text-[#f77f00]">
              Back to orders
            </Link>
          </div>
        )}

        {order && (
          <div className="space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between">
              <div>
                <p className="text-lg font-mono font-semibold text-arc-text-1">
                  Order #{order.order_id.slice(0, 8)}
                </p>
                <p className="text-sm text-arc-text-3">{fmtDate(order.created_at)}</p>
              </div>
              <Link
                href="/account/orders"
                className="text-sm font-medium text-[#f77f00] hover:text-[#e06f00]"
              >
                All Orders
              </Link>
            </div>

            {/* Timeline */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-5">
              <OrderTimeline
                orderStatus={order.status}
                items={order.items.map((item) => ({
                  productName: item.product_name,
                  size: item.size,
                  quantity: item.quantity,
                  jobStatuses: item.job_statuses,
                }))}
              />
            </div>

            {/* Items */}
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Items</h3>
              <div className="space-y-3">
                {order.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between text-sm">
                    <div>
                      <span className="font-medium text-arc-text-1">{item.product_name}</span>
                      <span className="text-arc-text-3 ml-2">({item.size})</span>
                      <span className="text-arc-text-3 ml-2">
                        {item.quantity} &times; {fmt(item.unit_price_cents)}
                      </span>
                    </div>
                    <span className="font-medium text-arc-text-1">{fmt(item.line_total_cents)}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Shipping Address */}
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
                <span className="text-arc-text-3">
                  {order.shipping_cents ? fmt(order.shipping_cents) : 'Free'}
                </span>
              </div>
              <div className="flex justify-between text-lg font-bold pt-3 border-t border-arc-border-1">
                <span className="text-arc-text-1">Total</span>
                <span className="text-[#f77f00]">{fmt(order.total_cents)}</span>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleReorder}
                className="flex-1 py-3 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold text-center transition-colors shadow-[0_0_20px_rgba(247,127,0,0.2)]"
              >
                Reorder
              </button>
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
