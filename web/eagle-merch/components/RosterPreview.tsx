'use client';

import type { RosterEntry } from './RosterEditor';

interface RosterPreviewProps {
  entries: RosterEntry[];
  productName: string;
  unitPriceCents: number;
  discountPct: number;
  onAddAllToCart: () => void;
}

export function RosterPreview({
  entries,
  productName,
  unitPriceCents,
  discountPct,
  onAddAllToCart,
}: RosterPreviewProps) {
  const discountedCents = Math.round(unitPriceCents * (1 - discountPct / 100));
  const totalCents = discountedCents * entries.length;

  const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;

  if (entries.length === 0) {
    return (
      <div className="border border-arc-border-1 rounded-xl p-6 text-center">
        <p className="text-arc-text-3 text-sm">
          Add roster entries above to see a preview of your team order.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Card Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
        {entries.map((entry, i) => (
          <div
            key={i}
            className="border border-arc-border-1 rounded-lg p-3 bg-arc-bg-2"
          >
            <p className="text-sm font-semibold text-arc-text-1 truncate">
              {entry.name || 'Unnamed'}
            </p>
            {entry.number && (
              <p className="text-xs text-arc-text-3 mt-0.5">#{entry.number}</p>
            )}
            <div className="flex items-center justify-between mt-2">
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-arc-bg-1 border border-arc-border-1 text-arc-text-2">
                {entry.size}
              </span>
              <span className="text-xs font-medium text-arc-text-1">
                {formatPrice(discountedCents)}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Total + Add All */}
      <div className="border border-arc-border-1 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-sm text-arc-text-2">
          <span className="font-semibold text-arc-text-1">{entries.length}</span>
          {' '}items &times; {formatPrice(discountedCents)}
          {discountPct > 0 && (
            <span className="text-[#f77f00] ml-1">(-{discountPct}%)</span>
          )}
          {' '}={' '}
          <span className="text-lg font-bold text-arc-text-1">{formatPrice(totalCents)}</span>
        </div>

        <button
          type="button"
          onClick={onAddAllToCart}
          className="px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors shadow-[0_0_20px_rgba(247,127,0,0.2)] whitespace-nowrap"
        >
          Add All to Cart ({entries.length} items)
        </button>
      </div>
    </div>
  );
}
