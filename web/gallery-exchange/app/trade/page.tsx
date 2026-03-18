'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import { OrderEntryPanel } from '../../components/OrderEntryPanel';
import { OrderBookDisplay } from '../../components/OrderBookDisplay';
import { PriceChart } from '../../components/PriceChart';
import { SectionHeader } from '../../components/SectionHeader';

interface ListingOption {
  listing_id: string;
  title: string;
  share_price_usd: number;
  status: string;
}

export default function TradePage() {
  const [listings, setListings] = useState<ListingOption[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [orderBook, setOrderBook] = useState<{ bids: any[]; asks: any[] }>({ bids: [], asks: [] });
  const [priceHistory, setPriceHistory] = useState<any[]>([]);

  useEffect(() => {
    request<any>('/ops/fractional-listings', { unwrapData: false })
      .then((r) => {
        const items = r?.data ?? r?.listings ?? [];
        setListings(items);
        if (items.length > 0 && !selectedId) setSelectedId(items[0].listing_id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    request<any>(`/ops/marketplace/orderbook/${selectedId}`, { unwrapData: false })
      .then((r) => setOrderBook({ bids: r?.data?.bids ?? r?.bids ?? [], asks: r?.data?.asks ?? r?.asks ?? [] }))
      .catch(() => setOrderBook({ bids: [], asks: [] }));
    request<any>(`/ops/marketplace/price-history/${selectedId}`, { unwrapData: false })
      .then((r) => setPriceHistory(r?.data ?? r?.history ?? []))
      .catch(() => setPriceHistory([]));
  }, [selectedId]);

  const handlePlaceOrder = async (order: any) => {
    await request<any>('/ops/marketplace/orders', {
      method: 'POST',
      body: order,
      unwrapData: false,
    });
  };

  const selectedListing = listings.find((l) => l.listing_id === selectedId);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Quick Trade"
        subtitle="Select an artwork and place buy or sell orders directly on the exchange order book."
      />

      {/* How trading works */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <p className="text-arc-text-3 text-[10px] uppercase tracking-wider mb-0.5">Limit Orders</p>
            <p className="text-arc-text-2">Set your price and wait for a matching counterparty. Your order stays on the book until filled or cancelled.</p>
          </div>
          <div>
            <p className="text-arc-text-3 text-[10px] uppercase tracking-wider mb-0.5">Market Orders</p>
            <p className="text-arc-text-2">Execute immediately at the best available price. Fast execution but price may vary from the displayed quote.</p>
          </div>
          <div>
            <p className="text-arc-text-3 text-[10px] uppercase tracking-wider mb-0.5">Trading Fee</p>
            <p className="text-arc-text-2">A 2.5% transaction fee is applied to each executed trade. No fees for placing or cancelling orders.</p>
          </div>
        </div>
      </div>

      {/* Artwork selector */}
      <div>
        <label className="block text-[11px] font-medium text-arc-text-3 mb-1">Select Artwork</label>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="w-full max-w-md px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:outline-none focus:border-[var(--exchange-accent)]"
        >
          <option value="">Choose an artwork...</option>
          {listings.map((l) => (
            <option key={l.listing_id} value={l.listing_id}>
              {l.title} -- ${l.share_price_usd?.toFixed(2)}/share ({l.status})
            </option>
          ))}
        </select>
      </div>

      {selectedId && (
        <>
          {selectedListing && (
            <div className="flex items-baseline gap-4">
              <h2 className="text-lg font-bold text-arc-text-1">{selectedListing.title}</h2>
              <span className="text-sm tabular-nums text-[var(--exchange-accent)] font-medium">${selectedListing.share_price_usd?.toFixed(2)} / share</span>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <PriceChart data={priceHistory} />
            </div>
            <div className="space-y-4">
              <OrderEntryPanel
                listingId={selectedId}
                bestBid={orderBook.bids[0]?.price}
                bestAsk={orderBook.asks[0]?.price}
                onSubmit={handlePlaceOrder}
              />
              <OrderBookDisplay bids={orderBook.bids} asks={orderBook.asks} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
