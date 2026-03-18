'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import type { Listing } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Product Detail (inner) ─────────────────────────────────── */

function ProductDetail() {
  const params = useSearchParams();
  const listingIdFromQuery = params.get('listing_id') || params.get('id') || '';
  const tokenIdFromQuery = params.get('token_id') || params.get('id') || '';
  const seededTitle = params.get('title') || '';
  const seededArtist = params.get('artist_name') || '';
  const seededTier = params.get('tier') || '';
  const seededCurrency = params.get('currency') || '';
  const seededStatus = params.get('status') || '';
  const hasSeededPrice = params.has('price_cents');
  const seededPriceCents = Number(params.get('price_cents') || '0');
  const [addingToCart, setAddingToCart] = useState(false);
  const [cartMessage, setCartMessage] = useState<string | null>(null);

  const seededItem = useMemo((): Listing | undefined => {
    const hasSeedData = Boolean(
      seededTitle ||
      seededArtist ||
      seededTier ||
      seededCurrency ||
      seededStatus ||
      hasSeededPrice,
    );

    if (!hasSeedData) {
      return undefined;
    }

    const normalizedStatus: Listing['status'] =
      seededStatus === 'sold' || seededStatus === 'cancelled' || seededStatus === 'expired'
        ? seededStatus
        : 'active';

    return {
      listing_id: listingIdFromQuery,
      token_id: tokenIdFromQuery,
      seller_person_id: '',
      price_cents: hasSeededPrice && Number.isFinite(seededPriceCents) ? seededPriceCents : 0,
      currency: seededCurrency || 'USD',
      status: normalizedStatus,
      listed_at: '',
      title: seededTitle || undefined,
      master_title: seededTitle || undefined,
      artist_name: seededArtist || undefined,
      tier: seededTier || undefined,
    };
  }, [
    listingIdFromQuery,
    tokenIdFromQuery,
    seededTitle,
    seededArtist,
    seededTier,
    seededCurrency,
    seededStatus,
    hasSeededPrice,
    seededPriceCents,
  ]);

  const shouldFetchFallback = !seededItem && Boolean(listingIdFromQuery || tokenIdFromQuery);

  const { data: fallbackItem, isLoading, error } = useApi(
    async () => {
      if (!shouldFetchFallback) {
        return null;
      }

      if (
        listingIdFromQuery &&
        tokenIdFromQuery &&
        listingIdFromQuery === tokenIdFromQuery
      ) {
        try {
          return await api.marketplace.getListingById(listingIdFromQuery);
        } catch {
          return api.marketplace.getListingByTokenId(tokenIdFromQuery);
        }
      }

      if (listingIdFromQuery) {
        return api.marketplace.getListingById(listingIdFromQuery);
      }

      if (tokenIdFromQuery) {
        return api.marketplace.getListingByTokenId(tokenIdFromQuery);
      }

      return null;
    },
    [shouldFetchFallback, listingIdFromQuery, tokenIdFromQuery]
  );

  const placeholderItem: Listing = {
    listing_id: '',
    token_id: '',
    seller_person_id: '',
    price_cents: 0,
    currency: 'USD',
    status: 'active',
    listed_at: '',
    title: 'Artwork',
    master_title: 'Artwork',
    artist_name: 'Unknown Artist',
  };

  const item: Listing | undefined =
    seededItem ??
    fallbackItem ??
    (!listingIdFromQuery && !tokenIdFromQuery ? placeholderItem : undefined);

  async function handleAddToCart() {
    const tokenId = item?.token_id || tokenIdFromQuery;
    if (!tokenId) {
      setCartMessage('Unable to determine token ID for this item.');
      return;
    }
    setAddingToCart(true);
    setCartMessage(null);
    try {
      const cart = await api.marketplace.createCart();
      await api.marketplace.addToCart(cart.cart_id, tokenId);
      setCartMessage('Added to cart');
    } catch (err: unknown) {
      setCartMessage(err instanceof Error ? err.message : 'Failed to add to cart');
    } finally {
      setAddingToCart(false);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
          <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <p className="text-sm text-arc-danger">{error}</p>
        <Link href="/discover" className="inline-flex mt-4 text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          &larr; Back to Discover
        </Link>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <p className="text-sm text-arc-text-2">Artwork details are unavailable for this listing.</p>
        <Link href="/discover" className="inline-flex mt-4 text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          &larr; Back to Discover
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      {/* Breadcrumb */}
      <nav className="text-sm text-arc-text-3 mb-8">
        <Link href="/discover" className="hover:text-arc-text-1 transition-colors">Discover</Link>
        <span className="mx-2">/</span>
        <span className="text-arc-text-2">{item?.master_title || item?.title || 'Artwork'}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        {/* ── Left: Artwork Image ─────────────────────── */}
        <div className="aspect-square bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 flex items-center justify-center relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-t from-arc-black/30 to-transparent" />
          <div className="text-center z-10">
            <svg className="w-16 h-16 text-arc-text-3 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <p className="text-sm text-arc-text-3">High-resolution artwork</p>
          </div>
        </div>

        {/* ── Right: Details ──────────────────────────── */}
        <div className="flex flex-col">
          {/* Tier badge */}
          <span className="inline-flex self-start items-center px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-gold-dim border border-arc-gold-border text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-arc-gold-1 mb-3">
            {item?.tier || 'Edition'}
          </span>

          <h1 className="text-2xl lg:text-3xl font-bold text-arc-text-1 font-display tracking-tight mb-2">
            {item?.master_title || item?.title || 'Untitled'}
          </h1>

          <p className="text-sm text-arc-text-2 mb-6">
            by {item?.artist_name || 'Unknown Artist'}
          </p>

          {/* Price card */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 mb-6">
            <p className="text-xs text-arc-text-3 uppercase tracking-wider mb-1">Price</p>
            <p className="text-3xl font-bold text-arc-text-1 font-mono tabular-nums">
              ${((item?.price_cents || 0) / 100).toFixed(2)}
            </p>
            <p className="text-xs text-arc-text-3 mt-1">{item?.currency || 'USD'}</p>
          </div>

          {/* Actions */}
          <div className="flex gap-3 mb-6">
            <button
              onClick={handleAddToCart}
              disabled={addingToCart}
              className="flex-1 py-3 bg-arc-gold-1 text-arc-black font-semibold text-sm rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all duration-[var(--arc-transition-fast)] shadow-gold-glow hover:shadow-gold-glow-lg arc-glint"
            >
              {addingToCart ? 'Adding...' : 'Add to Cart'}
            </button>
            <Link
              href="/cart"
              className="px-5 py-3 bg-arc-bg-2 text-arc-text-1 text-sm font-medium border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors text-center"
            >
              View Cart
            </Link>
          </div>

          {cartMessage && (
            <p className={`text-sm mb-4 ${cartMessage.includes('Added') ? 'text-arc-success' : 'text-arc-danger'}`}>
              {cartMessage}
            </p>
          )}

          {/* Provenance info */}
          <div className="border-t border-arc-border-1 pt-6 space-y-4">
            <h2 className="text-sm font-semibold text-arc-text-1">Provenance & Authentication</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-small)] p-3">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Certificate</p>
                <p className="text-sm text-arc-text-1 font-mono">Verified</p>
              </div>
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-small)] p-3">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Chain</p>
                <p className="text-sm text-arc-text-1 font-mono">On-Chain</p>
              </div>
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-small)] p-3">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Status</p>
                <p className="text-sm text-arc-text-1">{item?.status || 'Active'}</p>
              </div>
              <div className="bg-arc-bg-1 rounded-[var(--arc-radius-small)] p-3">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Listing ID</p>
                <p className="text-xs text-arc-text-2 font-mono truncate">{item?.listing_id || listingIdFromQuery}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Page wrapper with Suspense for useSearchParams ──────── */

export default function ProductPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-96">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      }
    >
      <ProductDetail />
    </Suspense>
  );
}
