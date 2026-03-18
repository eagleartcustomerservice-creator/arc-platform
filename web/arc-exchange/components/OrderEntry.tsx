'use client';

import { useState } from 'react';
import { useAuth } from '@arc/shared/hooks/useAuth';
import Link from 'next/link';

interface OrderEntryProps {
  listingId: string;
  bestBid?: number;
  bestAsk?: number;
  onSubmit: (order: {
    listing_id: string;
    side: 'buy' | 'sell';
    order_type: 'limit' | 'market';
    price?: number;
    quantity: number;
  }) => Promise<void>;
}

const FEE_RATE = 0.025;

export function OrderEntry({ listingId, bestBid, bestAsk, onSubmit }: OrderEntryProps) {
  const { isAuthenticated } = useAuth();
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [orderType, setOrderType] = useState<'limit' | 'market'>('limit');
  const [price, setPrice] = useState(bestAsk?.toString() ?? '');
  const [quantity, setQuantity] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);

  const priceNum = parseFloat(price) || 0;
  const qtyNum = parseInt(quantity) || 0;
  const orderValue = priceNum * qtyNum;
  const fee = orderValue * FEE_RATE;

  if (!isAuthenticated) {
    return (
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-6 text-center">
        <p className="text-sm text-arc-text-2 mb-3">Sign in to start trading</p>
        <Link
          href="/login"
          className="inline-flex px-6 py-2 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] transition-colors"
        >
          Sign In to Trade
        </Link>
      </div>
    );
  }

  const handleSubmit = async () => {
    setShowConfirm(false);
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        listing_id: listingId,
        side,
        order_type: orderType,
        price: orderType === 'limit' ? priceNum : undefined,
        quantity: qtyNum,
      });
      setQuantity('');
      setPrice('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Place Order</h3>

      {/* Buy/Sell toggle */}
      <div className="grid grid-cols-2 gap-1 bg-arc-bg-3 rounded-[var(--arc-radius-button)] p-0.5 mb-3">
        <button
          onClick={() => setSide('buy')}
          className={`py-1.5 text-xs font-semibold rounded-[var(--arc-radius-small)] transition-colors ${
            side === 'buy' ? 'bg-[var(--exchange-accent)] text-white' : 'text-arc-text-3 hover:text-arc-text-1'
          }`}
        >
          Buy
        </button>
        <button
          onClick={() => setSide('sell')}
          className={`py-1.5 text-xs font-semibold rounded-[var(--arc-radius-small)] transition-colors ${
            side === 'sell' ? 'bg-red-500 text-white' : 'text-arc-text-3 hover:text-arc-text-1'
          }`}
        >
          Sell
        </button>
      </div>

      {/* Order type */}
      <div className="grid grid-cols-2 gap-1 mb-3">
        {(['limit', 'market'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setOrderType(t)}
            className={`py-1 text-[11px] font-medium rounded-[var(--arc-radius-small)] border transition-colors capitalize ${
              orderType === t
                ? 'border-[var(--exchange-accent)] text-[var(--exchange-accent)] bg-[var(--exchange-accent-dim)]'
                : 'border-arc-border-1 text-arc-text-3 hover:text-arc-text-1'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {orderType === 'limit' && (
        <div className="mb-3">
          <label className="block text-[11px] font-medium text-arc-text-3 mb-1">Price (USD)</label>
          <input
            type="number"
            step="0.01"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-[var(--exchange-accent)] focus:outline-none tabular-nums"
            placeholder="0.00"
          />
        </div>
      )}

      <div className="mb-3">
        <label className="block text-[11px] font-medium text-arc-text-3 mb-1">Shares</label>
        <input
          type="number"
          step="1"
          min="1"
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-[var(--exchange-accent)] focus:outline-none tabular-nums"
          placeholder="0"
        />
      </div>

      {qtyNum > 0 && priceNum > 0 && (
        <div className="text-xs text-arc-text-3 space-y-1 mb-3 border-t border-arc-border-1 pt-2">
          <div className="flex justify-between">
            <span>Order Value</span>
            <span className="text-arc-text-1 tabular-nums">${orderValue.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span>Est. Fee (2.5%)</span>
            <span className="text-arc-text-1 tabular-nums">${fee.toFixed(2)}</span>
          </div>
          <div className="flex justify-between font-medium text-arc-text-1">
            <span>Total</span>
            <span className="tabular-nums">${(orderValue + fee).toFixed(2)}</span>
          </div>
        </div>
      )}

      {error && (
        <div className="px-3 py-2 rounded-[var(--arc-radius-small)] bg-arc-danger-dim border border-arc-danger/30 text-[11px] text-arc-danger mb-3">
          {error}
        </div>
      )}

      {showConfirm ? (
        <div className="border border-[var(--exchange-accent-border)] bg-[var(--exchange-accent-dim)] rounded-[var(--arc-radius-small)] p-3 mb-3">
          <p className="text-xs text-arc-text-1 mb-2">
            Confirm {side} {qtyNum} shares{orderType === 'limit' ? ` at $${priceNum.toFixed(2)}` : ' at market price'}?
          </p>
          <div className="flex gap-2">
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="flex-1 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] disabled:opacity-40 transition-colors"
            >
              {submitting ? 'Submitting...' : 'Confirm'}
            </button>
            <button
              onClick={() => setShowConfirm(false)}
              className="flex-1 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 text-arc-text-2 hover:text-arc-text-1 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setShowConfirm(true)}
          disabled={qtyNum <= 0 || (orderType === 'limit' && priceNum <= 0)}
          className={`w-full py-2.5 text-sm font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
            side === 'buy'
              ? 'bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)]'
              : 'bg-red-500 text-white hover:bg-red-600'
          }`}
        >
          {side === 'buy' ? 'Buy' : 'Sell'} Shares
        </button>
      )}
    </div>
  );
}
