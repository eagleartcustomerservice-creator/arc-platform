'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';
import { MerchHeader } from '../../../components/MerchHeader';
import { MerchFooter } from '../../../components/MerchFooter';
import { AccountNav } from '../../../components/AccountNav';
import { getCartCount } from '../../../lib/cart';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface QuoteSummary {
  quote_id: string;
  product_name: string;
  quantity: number;
  status: string;
  quoted_price_cents?: number | null;
  created_at: string;
}

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-arc-bg-2 text-arc-text-3 border border-arc-border-1',
  quoted: 'bg-[#f77f00]/10 text-[#f77f00] border border-[#f77f00]/20',
  accepted: 'bg-green-500/10 text-green-400 border border-green-500/20',
  declined: 'bg-red-500/10 text-red-400 border border-red-500/20',
  expired: 'bg-gray-500/10 text-gray-400 border border-gray-500/20',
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

export default function QuotesPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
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

  // Fetch quotes
  useEffect(() => {
    if (authLoading || !isAuthenticated) return;
    const token = localStorage.getItem('arc_access_token');
    if (!token) return;

    let cancelled = false;
    fetch(`${API}/eagle/merch/account/quotes`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load quotes');
        const data = await res.json();
        if (!cancelled) {
          setQuotes(data?.data?.quotes ?? data?.quotes ?? data?.data ?? []);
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
        <AccountNav activeTab="quotes" />

        {loading ? (
          <div className="flex justify-center py-12">
            <div className="w-8 h-8 rounded-full border-4 border-arc-border-1 border-t-[#f77f00] animate-spin" />
          </div>
        ) : quotes.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-arc-text-3 mb-4">No quote requests yet</p>
            <p className="text-sm text-arc-text-3">
              Order 100+ of any product to request a custom quote.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {quotes.map((quote) => (
              <div
                key={quote.quote_id}
                className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-4"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-arc-text-1">
                      {quote.product_name}
                    </p>
                    <p className="text-xs text-arc-text-3 mt-0.5">
                      {fmtDate(quote.created_at)} &middot; Qty: {quote.quantity}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {quote.status === 'quoted' && quote.quoted_price_cents != null && (
                      <span className="text-sm font-semibold text-arc-text-1">
                        {fmt(quote.quoted_price_cents)}
                      </span>
                    )}
                    <span
                      className={`text-xs font-medium px-2.5 py-1 rounded-full capitalize ${
                        STATUS_COLORS[quote.status] ?? 'bg-arc-bg-2 text-arc-text-2'
                      }`}
                    >
                      {quote.status}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <MerchFooter />
    </div>
  );
}
