'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '@arc/shared/lib/api-client';
import { PriceDisplay } from '../../../components/PriceDisplay';
import { PriceChart } from '../../../components/PriceChart';
import { OrderBook } from '../../../components/OrderBook';
import { OrderEntry } from '../../../components/OrderEntry';
import { WatchlistButton } from '../../../components/WatchlistButton';
import { InfoPanel } from '../../../components/InfoPanel';
import { usePriceUpdates } from '../../../hooks/usePriceUpdates';
import { LoadingSpinner } from '@arc/shared/components/LoadingSpinner';

interface ListingDetail {
  listing_id: string;
  title?: string;
  artist_name?: string;
  share_price?: number;
  price_per_share?: number;
  total_shares?: number;
  sold_shares?: number;
  shareholder_count?: number;
  status?: string;
  description?: string;
  funding_raised_usd?: number;
  funding_goal_usd?: number;
  [key: string]: unknown;
}

export default function ArtworkDetailPage() {
  const params = useParams();
  const listingId = params.listing_id as string;
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [orderBook, setOrderBook] = useState<{ bids: { price: number; quantity: number }[]; asks: { price: number; quantity: number }[] }>({ bids: [], asks: [] });
  const [loading, setLoading] = useState(true);
  const { priceHistory, currentPrice, change24h } = usePriceUpdates(listingId);

  useEffect(() => {
    async function load() {
      try {
        const [detail, book] = await Promise.all([
          api.exchange.getListingDetails(listingId),
          api.exchange.getOrderBook(listingId).catch(() => ({ bids: [], asks: [] })),
        ]);
        setListing(detail as ListingDetail);
        const b = book as { bids?: { price: number; quantity: number }[]; asks?: { price: number; quantity: number }[] };
        setOrderBook({ bids: b.bids ?? [], asks: b.asks ?? [] });
      } catch {
        // Will show empty state
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [listingId]);

  const handleOrder = async (order: { listing_id: string; side: 'buy' | 'sell'; order_type: 'limit' | 'market'; price?: number; quantity: number }) => {
    await api.exchange.placeOrder(order);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const price = currentPrice ?? listing?.share_price ?? listing?.price_per_share ?? 0;
  const totalShares = listing?.total_shares ?? 0;
  const soldShares = listing?.sold_shares ?? 0;
  const marketCap = price * totalShares;
  const fmtCap = marketCap >= 1_000_000
    ? `$${(marketCap / 1_000_000).toFixed(2)}M`
    : marketCap >= 1_000
      ? `$${(marketCap / 1_000).toFixed(1)}K`
      : `$${marketCap.toFixed(0)}`;

  return (
    <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-8">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1 font-display">{listing?.title ?? 'Artwork'}</h1>
          {listing?.artist_name && <p className="text-sm text-arc-text-3 mt-1">{listing.artist_name}</p>}
        </div>
        <WatchlistButton listingId={listingId} />
      </div>

      <PriceDisplay price={price} change24h={change24h} />

      {/* Trading stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4 mb-6">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-3 py-2">
          <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Market Cap</p>
          <p className="text-sm font-semibold text-arc-text-1 tabular-nums">{fmtCap}</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-3 py-2">
          <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Total Shares</p>
          <p className="text-sm font-semibold text-arc-text-1 tabular-nums">{totalShares.toLocaleString()}</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-3 py-2">
          <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Sold</p>
          <p className="text-sm font-semibold text-arc-text-1 tabular-nums">{soldShares.toLocaleString()}</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-3 py-2">
          <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Shareholders</p>
          <p className="text-sm font-semibold text-arc-text-1 tabular-nums">{listing?.shareholder_count ?? '--'}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Chart + info */}
        <div className="lg:col-span-2 space-y-6">
          <PriceChart data={priceHistory} />

          <InfoPanel
            title="Share Structure"
            items={[
              { label: 'Status', value: listing?.status ?? '--' },
              { label: 'Share Price', value: `$${price.toFixed(2)}` },
              { label: 'Total Shares', value: totalShares.toLocaleString() },
              { label: 'Shares Sold', value: soldShares.toLocaleString() },
              { label: 'Available', value: (totalShares - soldShares).toLocaleString() },
              { label: 'Shareholders', value: String(listing?.shareholder_count ?? '--') },
            ]}
          />

          {/* Share structure explanation */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-2">About This Listing</h3>
            <p className="text-xs text-arc-text-2 leading-relaxed">
              This artwork has been divided into {totalShares.toLocaleString()} fractional shares.
              Each share represents a {totalShares > 0 ? (100 / totalShares).toFixed(4) : '0'}% ownership stake
              in the underlying physical artwork. Shareholders receive pro-rata voting rights on governance
              proposals and dividend distributions from exhibition loans, licensing, and sales.
            </p>
          </div>

          <OrderBook bids={orderBook.bids} asks={orderBook.asks} />
        </div>

        {/* Right: Order entry */}
        <div>
          <OrderEntry
            listingId={listingId}
            bestBid={orderBook.bids[0]?.price}
            bestAsk={orderBook.asks[0]?.price}
            onSubmit={handleOrder}
          />
        </div>
      </div>
    </div>
  );
}
