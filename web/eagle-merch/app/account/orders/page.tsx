'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import useAuth from '@arc/shared/hooks/useAuth';
import { MerchHeader } from '../../../components/MerchHeader';
import { MerchFooter } from '../../../components/MerchFooter';
import { AccountNav } from '../../../components/AccountNav';
import { getCartCount } from '../../../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface OrderSummary {
  order_id: string;
  status: string;
  item_count: number;
  total_cents: number;
  created_at: string;
}

const STATUS_COLORS: Record<string, string> = {
  confirmed: 'bg-arc-bg-2 text-arc-text-2 border border-arc-border-1',
  processing: 'bg-[#f77f00]/10 text-[#f77f00] border border-[#f77f00]/20',
  shipped: 'bg-blue-500/10 text-blue-400 border border-blue-500/20',
  delivered: 'bg-green-500/10 text-green-400 border border-green-500/20',
  cancelled: 'bg-red-500/10 text-red-400 border border-red-500/20',
};

function fmt(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function OrderHistoryPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setCartCount(getCartCount());
  }, []);

  // Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [authLoading, isAuthenticated, router]);

  // Fetch orders
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API}/eagle/merch/account/orders`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load orders');
        const data = await res.json();
        if (!cancelled) {
          setOrders(data?.data?.orders ?? data?.orders ?? data?.data ?? []);
        }
      })
      .catch(() => {
        // Leave empty
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [authLoading, isAuthenticated]);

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

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin" />
          </div>
        ) : orders.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-arc-text-3 mb-4">No orders yet. Start designing!</p>
            <Link
              href="/"
              className="inline-block px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors"
            >
              Browse Catalog
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <Link
                key={order.order_id}
                href={`/account/orders/${order.order_id}`}
                className="block bg-arc-bg-2 border border-arc-border-1 rounded-xl p-4 hover:border-arc-border-2 transition-all"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-mono font-medium text-arc-text-1">
                      #{order.order_id.slice(0, 8)}
                    </p>
                    <p className="text-xs text-arc-text-3 mt-0.5">
                      {fmtDate(order.created_at)} &middot; {order.item_count} item{order.item_count !== 1 ? 's' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-semibold text-arc-text-1">
                      {fmt(order.total_cents)}
                    </span>
                    <span
                      className={`text-xs font-medium px-2.5 py-1 rounded-full capitalize ${
                        STATUS_COLORS[order.status] ?? 'bg-arc-bg-2 text-arc-text-2'
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      <MerchFooter />
    </div>
  );
}
