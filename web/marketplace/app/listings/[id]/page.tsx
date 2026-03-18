'use client';

import { use } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import { useState } from 'react';
import type { Listing } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Helpers ────────────────────────────────────────────────── */

function TierBadge({ tier }: { tier?: string }) {
  if (!tier) return null;
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-gold-dim border border-arc-gold-border text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-arc-gold-1">
      {tier}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'bg-arc-success-dim text-arc-success border-arc-success/25',
    sold: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
    cancelled: 'bg-arc-danger-dim text-arc-danger border-arc-danger/25',
    expired: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status] ?? map.sold}`}>
      {status}
    </span>
  );
}

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center h-96">
      <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
        <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/* ── Add to Cart Button ─────────────────────────────────────── */

function AddToCartButton({ listing }: { listing: Listing }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const canBuy = listing.status === 'active' && Boolean(listing.token_id);

  async function handleAddToCart() {
    if (!canBuy) return;
    setBusy(true);
    setMessage(null);
    try {
      const cart = await api.marketplace.createCart();
      await api.marketplace.addToCart(cart.cart_id, listing.token_id);
      setMessage({ type: 'success', text: 'Added to cart successfully.' });
    } catch (err: unknown) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to add to cart.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-3">
        <button
          onClick={handleAddToCart}
          disabled={!canBuy || busy}
          className="flex-1 py-3 bg-arc-gold-1 text-arc-black font-semibold text-sm rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all duration-[var(--arc-transition-fast)] shadow-gold-glow hover:shadow-gold-glow-lg arc-glint"
        >
          {busy ? 'Adding...' : canBuy ? 'Add to Cart' : listing.status === 'sold' ? 'Sold' : 'Unavailable'}
        </button>
        <Link
          href="/cart"
          className="px-5 py-3 bg-arc-bg-2 text-arc-text-1 text-sm font-medium border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors text-center"
        >
          View Cart
        </Link>
      </div>
      {message && (
        <p className={`text-sm ${message.type === 'success' ? 'text-arc-success' : 'text-arc-danger'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────── */

export default function ListingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);

  const { data: listing, isLoading, error } = useApi<Listing>(
    () => api.marketplace.getListingById(id),
    [id],
  );

  if (isLoading) return <LoadingSpinner />;

  if (error) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <p className="text-sm text-arc-danger mb-4">{error}</p>
        <Link href="/discover" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          ← Back to Discover
        </Link>
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <p className="text-sm text-arc-text-3 mb-4">Listing not found.</p>
        <Link href="/discover" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          ← Back to Discover
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-8">
        <Link href="/discover" className="hover:text-arc-text-1 transition-colors">Discover</Link>
        <span>/</span>
        <span className="text-arc-text-2 truncate max-w-xs">
          {listing.master_title || listing.title || 'Artwork'}
        </span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        {/* ── Left: Artwork Image Placeholder ─────── */}
        <div className="aspect-square bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 flex items-center justify-center relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-t from-arc-black/30 to-transparent" />
          <div className="text-center z-10">
            <svg className="w-16 h-16 text-arc-text-3 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <p className="text-sm text-arc-text-3">High-resolution artwork</p>
          </div>
          {/* Status overlay for non-active listings */}
          {listing.status !== 'active' && (
            <div className="absolute inset-0 bg-arc-black/50 flex items-center justify-center">
              <span className="text-xl font-bold uppercase tracking-widest text-white/80">
                {listing.status}
              </span>
            </div>
          )}
        </div>

        {/* ── Right: Details ──────────────────────── */}
        <div className="flex flex-col">
          {/* Tier + status badges */}
          <div className="flex items-center gap-2 mb-3">
            <TierBadge tier={listing.tier} />
            <StatusBadge status={listing.status} />
          </div>

          {/* Title */}
          <h1 className="text-2xl lg:text-3xl font-bold text-arc-text-1 font-display tracking-tight mb-2">
            {listing.master_title || listing.title || 'Untitled'}
          </h1>
          <p className="text-sm text-arc-text-2 mb-6">
            by {listing.artist_name || 'Unknown Artist'}
          </p>

          {/* Edition info */}
          {(listing.edition_number || listing.edition_total) && (
            <p className="text-xs text-arc-text-3 mb-4 font-mono">
              Edition {listing.edition_number ?? '?'} of {listing.edition_total ?? '?'}
            </p>
          )}

          {/* Price card */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 mb-6">
            <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-1">Price</p>
            <p className="text-3xl font-bold text-arc-text-1 font-mono tabular-nums">
              ${((listing.price_cents || 0) / 100).toFixed(2)}
            </p>
            <p className="text-xs text-arc-text-3 mt-1">{listing.currency || 'USD'}</p>
          </div>

          {/* Cart actions */}
          <AddToCartButton listing={listing} />

          {/* Provenance */}
          <div className="border-t border-arc-border-1 pt-6 mt-6 space-y-4">
            <h2 className="text-sm font-semibold text-arc-text-1">Provenance & Authentication</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-small)] p-3">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Certificate</p>
                <p className="text-sm text-arc-success font-medium">Verified</p>
              </div>
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-small)] p-3">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Chain</p>
                <p className="text-sm text-arc-text-1 font-mono">On-Chain</p>
              </div>
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-small)] p-3">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Listed</p>
                <p className="text-sm text-arc-text-2">
                  {listing.listed_at ? new Date(listing.listed_at).toLocaleDateString() : '—'}
                </p>
              </div>
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-small)] p-3">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Listing ID</p>
                <p className="text-xs text-arc-text-2 font-mono truncate">{listing.listing_id}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
