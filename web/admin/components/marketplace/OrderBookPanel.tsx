/**
 * Order Book Panel Component
 *
 * Real-time display of buy/sell orders with market depth visualization.
 */

'use client';

import { useState, useEffect } from 'react';
import { request } from '../../lib/api-client';

interface OrderBookEntry {
  price_per_share_usd: number;
  total_shares: number;
  order_count: number;
}

interface OrderBook {
  bids: OrderBookEntry[];
  asks: OrderBookEntry[];
  spread: {
    bid: number;
    ask: number;
    spread_usd: number;
    spread_pct: number;
  };
}

export function OrderBookPanel({ autoRefresh = false, refreshInterval = 5000 }) {
  const [selectedListing, setSelectedListing] = useState<string>('');
  const [listings, setListings] = useState<any[]>([]);
  const [orderBook, setOrderBook] = useState<OrderBook | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchListings();
  }, []);

  useEffect(() => {
    if (!selectedListing) return;

    fetchOrderBook();

    if (autoRefresh) {
      const interval = setInterval(fetchOrderBook, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [selectedListing, autoRefresh, refreshInterval]);

  const fetchListings = async () => {
    try {
      const res = await request<any>('/ops/fractional-ownership/listings?status=active&limit=50');
      if (res.ok && res.data) {
        setListings(res.data.listings || []);
        if (res.data.listings && res.data.listings.length > 0) {
          setSelectedListing(res.data.listings[0].listing_id);
        }
      }
    } catch (err) {
      console.error('Failed to fetch listings:', err);
    }
  };

  const fetchOrderBook = async () => {
    if (!selectedListing) return;

    setLoading(true);
    setError(null);

    try {
      const res = await request<any>(`/ops/marketplace/orderbook/${selectedListing}`);
      if (res.ok && res.data) {
        setOrderBook(res.data);
      } else {
        setError('Failed to load order book');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load order book');
    } finally {
      setLoading(false);
    }
  };

  const maxBidVolume = orderBook ? Math.max(...orderBook.bids.map(b => b.total_shares), 1) : 1;
  const maxAskVolume = orderBook ? Math.max(...orderBook.asks.map(a => a.total_shares), 1) : 1;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1">
        <h2 className="text-xl font-semibold text-arc-text-1">Order Book</h2>
        <p className="text-sm text-arc-text-2 mt-1">Real-time bids and asks with market depth</p>
      </div>

      <div className="p-6">
        {/* Listing Selection */}
        <div className="mb-6">
          <label htmlFor="listing-select" className="block text-sm font-medium text-arc-text-2 mb-2">
            Select Artwork
          </label>
          <select
            id="listing-select"
            value={selectedListing}
            onChange={(e) => setSelectedListing(e.target.value)}
            className="w-full px-4 py-3 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:ring-2 focus:ring-arc-gold-1 focus:border-arc-info"
          >
            {listings.map((listing) => (
              <option key={listing.listing_id} value={listing.listing_id}>
                {listing.master_title}
              </option>
            ))}
          </select>
        </div>

        {loading && (
          <div className="text-center py-8">
            <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-arc-info border-r-transparent"></div>
            <p className="text-sm text-arc-text-2 mt-2">Loading order book...</p>
          </div>
        )}

        {error && (
          <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-4">
            <p className="text-arc-danger text-sm">⚠️ {error}</p>
          </div>
        )}

        {!loading && !error && orderBook && (
          <>
            {/* Spread Display */}
            <div className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-4 mb-6">
              <div className="grid grid-cols-4 gap-4 text-center">
                <div>
                  <div className="text-xs text-arc-text-2 font-medium">Best Bid</div>
                  <div className="text-lg font-bold text-arc-success">
                    ${orderBook.spread.bid > 0 ? orderBook.spread.bid.toFixed(2) : '--'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-arc-text-2 font-medium">Best Ask</div>
                  <div className="text-lg font-bold text-arc-danger">
                    ${orderBook.spread.ask > 0 ? orderBook.spread.ask.toFixed(2) : '--'}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-arc-text-2 font-medium">Spread ($)</div>
                  <div className="text-lg font-bold text-arc-text-1">
                    ${orderBook.spread.spread_usd.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-arc-text-2 font-medium">Spread (%)</div>
                  <div className="text-lg font-bold text-arc-text-1">
                    {orderBook.spread.spread_pct.toFixed(2)}%
                  </div>
                </div>
              </div>
            </div>

            {/* Order Book Grid */}
            <div className="grid grid-cols-2 gap-6">
              {/* Bids (Buy Orders) */}
              <div>
                <h3 className="text-sm font-semibold text-arc-success mb-3 flex items-center">
                  <span className="mr-2">🟢</span> Bids (Buy Orders)
                </h3>
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-xs font-semibold text-arc-text-2 pb-2 border-b border-arc-border-1">
                    <div>Price</div>
                    <div className="text-right">Shares</div>
                    <div className="text-right">Orders</div>
                  </div>
                  {orderBook.bids.length === 0 ? (
                    <div className="text-sm text-arc-text-3 italic py-4">No buy orders</div>
                  ) : (
                    orderBook.bids.map((bid, idx) => (
                      <div key={idx} className="relative">
                        {/* Depth Bar */}
                        <div
                          className="absolute inset-0 bg-arc-success-dim rounded"
                          style={{ width: `${(bid.total_shares / maxBidVolume) * 100}%` }}
                        ></div>
                        {/* Order Data */}
                        <div className="relative grid grid-cols-3 gap-2 text-sm py-2 px-2">
                          <div className="font-semibold text-arc-success">
                            ${bid.price_per_share_usd.toFixed(2)}
                          </div>
                          <div className="text-right text-arc-text-1">
                            {bid.total_shares.toLocaleString()}
                          </div>
                          <div className="text-right text-arc-text-2">
                            {bid.order_count}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Asks (Sell Orders) */}
              <div>
                <h3 className="text-sm font-semibold text-arc-danger mb-3 flex items-center">
                  <span className="mr-2">🔴</span> Asks (Sell Orders)
                </h3>
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-xs font-semibold text-arc-text-2 pb-2 border-b border-arc-border-1">
                    <div>Price</div>
                    <div className="text-right">Shares</div>
                    <div className="text-right">Orders</div>
                  </div>
                  {orderBook.asks.length === 0 ? (
                    <div className="text-sm text-arc-text-3 italic py-4">No sell orders</div>
                  ) : (
                    orderBook.asks.map((ask, idx) => (
                      <div key={idx} className="relative">
                        {/* Depth Bar */}
                        <div
                          className="absolute inset-0 bg-arc-danger-dim rounded"
                          style={{ width: `${(ask.total_shares / maxAskVolume) * 100}%` }}
                        ></div>
                        {/* Order Data */}
                        <div className="relative grid grid-cols-3 gap-2 text-sm py-2 px-2">
                          <div className="font-semibold text-arc-danger">
                            ${ask.price_per_share_usd.toFixed(2)}
                          </div>
                          <div className="text-right text-arc-text-1">
                            {ask.total_shares.toLocaleString()}
                          </div>
                          <div className="text-right text-arc-text-2">
                            {ask.order_count}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Market Depth Summary */}
            <div className="mt-6 pt-6 border-t border-arc-border-1">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="text-arc-text-2">Total Bid Volume:</span>
                  <span className="ml-2 font-semibold text-arc-success">
                    {orderBook.bids.reduce((sum, b) => sum + b.total_shares, 0).toLocaleString()} shares
                  </span>
                </div>
                <div>
                  <span className="text-arc-text-2">Total Ask Volume:</span>
                  <span className="ml-2 font-semibold text-arc-danger">
                    {orderBook.asks.reduce((sum, a) => sum + a.total_shares, 0).toLocaleString()} shares
                  </span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
