'use client';

interface OrderBookLevel {
  price: number;
  quantity: number;
}

interface OrderBookDisplayProps {
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
}

export function OrderBookDisplay({ bids, asks }: OrderBookDisplayProps) {
  const maxBidCum = bids.reduce((s, b) => s + b.quantity, 0) || 1;
  const maxAskCum = asks.reduce((s, a) => s + a.quantity, 0) || 1;

  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  const spread = bestAsk > 0 && bestBid > 0 ? bestAsk - bestBid : 0;
  const spreadPct = bestBid > 0 ? ((spread / bestBid) * 100).toFixed(2) : '0.00';

  let bidCum = 0;
  let askCum = 0;

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Order Book</h3>

      <div className="grid grid-cols-2 gap-4">
        {/* Bids */}
        <div>
          <div className="flex justify-between text-[10px] font-semibold text-arc-text-3 uppercase tracking-wider mb-1 px-1">
            <span>Price</span>
            <span>Qty</span>
          </div>
          {bids.slice(0, 8).map((bid, i) => {
            bidCum += bid.quantity;
            const pct = (bidCum / maxBidCum) * 100;
            return (
              <div key={i} className="relative flex justify-between items-center text-xs py-0.5 px-1">
                <div
                  className="absolute inset-0 bg-[var(--exchange-accent)]/10 rounded-sm"
                  style={{ width: `${pct}%` }}
                />
                <span className="relative text-[var(--exchange-accent)] tabular-nums">${bid.price.toFixed(2)}</span>
                <span className="relative text-arc-text-2 tabular-nums">{bid.quantity}</span>
              </div>
            );
          })}
          {bids.length === 0 && (
            <p className="text-xs text-arc-text-3 px-1 py-2">No bids</p>
          )}
        </div>

        {/* Asks */}
        <div>
          <div className="flex justify-between text-[10px] font-semibold text-arc-text-3 uppercase tracking-wider mb-1 px-1">
            <span>Price</span>
            <span>Qty</span>
          </div>
          {asks.slice(0, 8).map((ask, i) => {
            askCum += ask.quantity;
            const pct = (askCum / maxAskCum) * 100;
            return (
              <div key={i} className="relative flex justify-between items-center text-xs py-0.5 px-1">
                <div
                  className="absolute right-0 inset-y-0 bg-red-500/10 rounded-sm"
                  style={{ width: `${pct}%` }}
                />
                <span className="relative text-red-400 tabular-nums">${ask.price.toFixed(2)}</span>
                <span className="relative text-arc-text-2 tabular-nums">{ask.quantity}</span>
              </div>
            );
          })}
          {asks.length === 0 && (
            <p className="text-xs text-arc-text-3 px-1 py-2">No asks</p>
          )}
        </div>
      </div>

      {spread > 0 && (
        <div className="text-center text-[10px] text-arc-text-3 mt-2 border-t border-arc-border-1 pt-2 tabular-nums">
          Spread: ${spread.toFixed(2)} ({spreadPct}%)
        </div>
      )}
    </div>
  );
}
