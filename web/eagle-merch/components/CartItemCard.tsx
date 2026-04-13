'use client';

import type { CartItem } from '../lib/cart';

interface CartItemCardProps {
  item: CartItem;
  onUpdateQuantity: (quantity: number) => void;
  onRemove: () => void;
}

function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function CartItemCard({ item, onUpdateQuantity, onRemove }: CartItemCardProps) {
  const lineTotal = item.unitPriceCents * item.quantity;

  return (
    <div className="flex items-center gap-4 bg-arc-bg-2 border border-arc-border-1 rounded-xl px-4 py-4">
      {/* Thumbnail */}
      <div className="w-16 h-16 rounded-lg bg-arc-bg-3 flex-shrink-0 overflow-hidden flex items-center justify-center">
        {item.imageDataUrl ? (
          <div
            className="w-full h-full"
            style={{
              backgroundImage: `url(${item.imageDataUrl})`,
              backgroundSize: item.placementMode === 'fit' ? 'contain' : 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }}
          />
        ) : (
          <span className="text-[10px] text-arc-text-3 text-center leading-tight px-1">{item.productName}</span>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-arc-text-1 truncate">{item.productName}</p>
        <p className="text-xs text-arc-text-3">Size: {item.size}</p>
      </div>

      {/* Quantity */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={() => onUpdateQuantity(Math.max(1, item.quantity - 1))}
          className="w-7 h-7 rounded-lg bg-arc-bg-3 border border-arc-border-1 text-arc-text-3 hover:text-arc-text-1 flex items-center justify-center text-sm transition-colors"
        >
          &minus;
        </button>
        <span className="text-sm font-medium text-arc-text-1 w-6 text-center">{item.quantity}</span>
        <button
          onClick={() => onUpdateQuantity(Math.min(500, item.quantity + 1))}
          className="w-7 h-7 rounded-lg bg-arc-bg-3 border border-arc-border-1 text-arc-text-3 hover:text-arc-text-1 flex items-center justify-center text-sm transition-colors"
        >
          +
        </button>
      </div>

      {/* Price */}
      <div className="text-right shrink-0 hidden sm:block">
        <p className="text-xs text-arc-text-3">{formatDollars(item.unitPriceCents)} ea.</p>
        <p className="text-sm font-semibold text-[#f77f00] font-mono">{formatDollars(lineTotal)}</p>
      </div>

      {/* Remove */}
      <button
        onClick={onRemove}
        className="text-arc-text-3 hover:text-red-400 transition-colors shrink-0"
        aria-label={`Remove ${item.productName}`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}
