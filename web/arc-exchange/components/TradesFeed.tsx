'use client';

interface Trade {
  price: number;
  quantity: number;
  timestamp: string;
  side: 'buy' | 'sell';
}

interface TradesFeedProps {
  trades: Trade[];
}

export function TradesFeed({ trades }: TradesFeedProps) {
  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Recent Trades</h3>

      <div className="flex justify-between text-[10px] font-semibold text-arc-text-3 uppercase tracking-wider mb-1 px-1">
        <span>Price</span>
        <span>Qty</span>
        <span>Time</span>
      </div>

      <div className="max-h-60 overflow-y-auto space-y-0.5">
        {trades.map((trade, i) => (
          <div key={i} className="flex justify-between items-center text-xs py-0.5 px-1">
            <span className={`tabular-nums font-medium ${trade.side === 'buy' ? 'text-[var(--exchange-accent)]' : 'text-red-400'}`}>
              ${trade.price.toFixed(2)}
            </span>
            <span className="text-arc-text-2 tabular-nums">{trade.quantity}</span>
            <span className="text-arc-text-3 tabular-nums text-[10px]">
              {new Date(trade.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        ))}
        {trades.length === 0 && (
          <p className="text-xs text-arc-text-3 px-1 py-4 text-center">No trades yet</p>
        )}
      </div>
    </div>
  );
}
