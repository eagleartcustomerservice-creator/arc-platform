/**
 * Trading Interface Component
 *
 * Buy/Sell order placement form with real-time price preview.
 */

'use client';

import { useState, useEffect } from 'react';
import { request } from '../../lib/api-client';

interface Listing {
  listing_id: string;
  master_title: string;
  price_per_share_usd: number;
  total_shares: number;
  sold_shares: number;
}

export function TradingInterface() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [selectedListing, setSelectedListing] = useState<string>('');
  const [orderType, setOrderType] = useState<'buy' | 'sell'>('buy');
  const [isLimitOrder, setIsLimitOrder] = useState(true);
  const [quantity, setQuantity] = useState<number>(0);
  const [pricePerShare, setPricePerShare] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    fetchListings();
  }, []);

  const fetchListings = async () => {
    try {
      const res = await request<any>('/ops/fractional-ownership/listings?status=active&limit=50');
      if (res.ok && res.data) {
        setListings(res.data.listings || []);
      }
    } catch (err) {
      console.error('Failed to fetch listings:', err);
    }
  };

  const selectedListingData = listings.find(l => l.listing_id === selectedListing);
  const totalValue = quantity * pricePerShare;
  const platformFee = totalValue * 0.025; // 2.5%
  const totalCost = totalValue + platformFee;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const res = await request<any>('/ops/marketplace/orders', {
        method: 'POST',
        body: JSON.stringify({
          listing_id: selectedListing,
          order_type: orderType,
          shares_quantity: quantity,
          price_per_share_usd: pricePerShare,
          is_limit_order: isLimitOrder,
        }),
      });

      if (res.ok) {
        setSuccess(`Order placed successfully! Order ID: ${res.data.order_id}. ${res.data.trades_executed} trades executed.`);
        // Reset form
        setQuantity(0);
        setPricePerShare(0);
      } else {
        setError(res.error?.reason || 'Failed to place order');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to place order');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1">
        <h2 className="text-xl font-semibold text-arc-text-1">Place Order</h2>
        <p className="text-sm text-arc-text-2 mt-1">Buy or sell fractional shares with limit or market orders</p>
      </div>

      <div className="p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Order Type Toggle */}
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Order Side</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOrderType('buy')}
                className={`flex-1 px-4 py-3 rounded-[var(--arc-radius-button)] font-semibold transition-colors ${
                  orderType === 'buy'
                    ? 'bg-arc-success text-white'
                    : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
                }`}
              >
                🟢 Buy
              </button>
              <button
                type="button"
                onClick={() => setOrderType('sell')}
                className={`flex-1 px-4 py-3 rounded-[var(--arc-radius-button)] font-semibold transition-colors ${
                  orderType === 'sell'
                    ? 'bg-arc-danger text-white'
                    : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
                }`}
              >
                🔴 Sell
              </button>
            </div>
          </div>

          {/* Listing Selection */}
          <div>
            <label htmlFor="listing" className="block text-sm font-medium text-arc-text-2 mb-2">
              Select Artwork
            </label>
            <select
              id="listing"
              value={selectedListing}
              onChange={(e) => {
                setSelectedListing(e.target.value);
                const listing = listings.find(l => l.listing_id === e.target.value);
                if (listing && !isLimitOrder) {
                  setPricePerShare(listing.price_per_share_usd);
                }
              }}
              className="w-full px-4 py-3 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:ring-2 focus:ring-arc-gold-1 focus:border-arc-info"
              required
            >
              <option value="">-- Select an artwork --</option>
              {listings.map((listing) => (
                <option key={listing.listing_id} value={listing.listing_id}>
                  {listing.master_title} (${listing.price_per_share_usd}/share)
                </option>
              ))}
            </select>
          </div>

          {selectedListingData && (
            <div className="bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-4">
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="text-arc-info font-medium">Current Price:</span>
                  <div className="text-arc-info font-semibold">${selectedListingData.price_per_share_usd}</div>
                </div>
                <div>
                  <span className="text-arc-info font-medium">Available Shares:</span>
                  <div className="text-arc-info font-semibold">
                    {(selectedListingData.total_shares - selectedListingData.sold_shares).toLocaleString()}
                  </div>
                </div>
                <div>
                  <span className="text-arc-info font-medium">Total Shares:</span>
                  <div className="text-arc-info font-semibold">{selectedListingData.total_shares.toLocaleString()}</div>
                </div>
              </div>
            </div>
          )}

          {/* Order Type (Limit/Market) */}
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Order Type</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsLimitOrder(true)}
                className={`flex-1 px-4 py-2 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors ${
                  isLimitOrder
                    ? 'bg-arc-info text-white'
                    : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
                }`}
              >
                Limit Order
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsLimitOrder(false);
                  if (selectedListingData) {
                    setPricePerShare(selectedListingData.price_per_share_usd);
                  }
                }}
                className={`flex-1 px-4 py-2 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors ${
                  !isLimitOrder
                    ? 'bg-arc-info text-white'
                    : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'
                }`}
              >
                Market Order
              </button>
            </div>
            <p className="text-xs text-arc-text-3 mt-1">
              {isLimitOrder
                ? 'Limit: Execute at your price or better (may not fill immediately)'
                : 'Market: Execute immediately at best available price'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {/* Quantity */}
            <div>
              <label htmlFor="quantity" className="block text-sm font-medium text-arc-text-2 mb-2">
                Quantity (Shares)
              </label>
              <input
                type="number"
                id="quantity"
                min="1"
                value={quantity || ''}
                onChange={(e) => setQuantity(parseInt(e.target.value) || 0)}
                className="w-full px-4 py-3 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:ring-2 focus:ring-arc-gold-1 focus:border-arc-info"
                placeholder="0"
                required
              />
            </div>

            {/* Price Per Share */}
            <div>
              <label htmlFor="price" className="block text-sm font-medium text-arc-text-2 mb-2">
                Price Per Share ($)
              </label>
              <input
                type="number"
                id="price"
                step="0.01"
                min="0.01"
                value={pricePerShare || ''}
                onChange={(e) => setPricePerShare(parseFloat(e.target.value) || 0)}
                disabled={!isLimitOrder}
                className={`w-full px-4 py-3 border border-arc-border-2 rounded-[var(--arc-radius-button)] focus:ring-2 focus:ring-arc-gold-1 focus:border-arc-info ${
                  !isLimitOrder ? 'bg-arc-bg-2 cursor-not-allowed' : ''
                }`}
                placeholder="0.00"
                required
              />
              {!isLimitOrder && (
                <p className="text-xs text-arc-text-3 mt-1">Market price (automatic)</p>
              )}
            </div>
          </div>

          {/* Order Summary */}
          {quantity > 0 && pricePerShare > 0 && (
            <div className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-4">
              <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Order Summary</h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-arc-text-2">Shares:</span>
                  <span className="text-arc-text-1 font-semibold">{quantity.toLocaleString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-2">Price per share:</span>
                  <span className="text-arc-text-1 font-semibold">${pricePerShare.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-2">Subtotal:</span>
                  <span className="text-arc-text-1 font-semibold">${totalValue.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-arc-text-2">Platform fee (2.5%):</span>
                  <span className="text-arc-text-1">${platformFee.toFixed(2)}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-arc-border-2">
                  <span className="text-arc-text-1 font-semibold">
                    Total {orderType === 'buy' ? 'Cost' : 'Proceeds'}:
                  </span>
                  <span className="text-lg font-bold text-arc-info">
                    ${orderType === 'buy' ? totalCost.toFixed(2) : (totalValue - platformFee).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Error/Success Messages */}
          {error && (
            <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-4">
              <p className="text-arc-danger text-sm font-semibold">⚠️ {error}</p>
            </div>
          )}

          {success && (
            <div className="bg-arc-success-dim border border-arc-success rounded-[var(--arc-radius-button)] p-4">
              <p className="text-arc-success text-sm font-semibold">✅ {success}</p>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading || !selectedListing || quantity === 0 || pricePerShare === 0}
            className={`w-full px-6 py-4 rounded-[var(--arc-radius-button)] font-semibold text-lg transition-colors ${
              loading || !selectedListing || quantity === 0 || pricePerShare === 0
                ? 'bg-arc-bg-3 text-arc-text-3 cursor-not-allowed'
                : orderType === 'buy'
                ? 'bg-arc-success hover:bg-arc-success text-white'
                : 'bg-arc-danger hover:bg-arc-danger text-white'
            }`}
          >
            {loading ? 'Placing Order...' : `Place ${orderType === 'buy' ? 'Buy' : 'Sell'} Order`}
          </button>
        </form>
      </div>
    </div>
  );
}
