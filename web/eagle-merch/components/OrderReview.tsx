'use client';

interface OrderItem {
  templateId: string;
  productName: string;
  size: string;
  quantity: number;
  unitPriceCents: number;
  imageDataUrl: string | null;
}

interface Props {
  items: OrderItem[];
}

function fmt(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export function OrderReview({ items }: Props) {
  const subtotal = items.reduce((s, i) => s + i.unitPriceCents * i.quantity, 0);

  return (
    <div className="space-y-4">
      {/* Item list */}
      <div className="space-y-3">
        {items.map((item, idx) => {
          const lineTotal = item.unitPriceCents * item.quantity;
          return (
            <div key={`${item.templateId}-${item.size}-${idx}`} className="flex items-center gap-3">
              {/* Thumbnail */}
              {item.imageDataUrl ? (
                <img
                  src={item.imageDataUrl}
                  alt={item.productName}
                  className="w-12 h-12 rounded-lg object-cover flex-shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-arc-bg-3 flex-shrink-0" />
              )}

              {/* Details */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-arc-text-1 truncate">{item.productName}</p>
                <p className="text-xs text-arc-text-3">
                  Size: {item.size} &middot; Qty: {item.quantity}
                </p>
              </div>

              {/* Line total */}
              <span className="text-sm font-medium text-arc-text-1 flex-shrink-0">{fmt(lineTotal)}</span>
            </div>
          );
        })}
      </div>

      {/* Totals */}
      <div className="border-t border-arc-border-1 pt-3 space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-arc-text-3">Subtotal</span>
          <span className="text-arc-text-1">{fmt(subtotal)}</span>
        </div>
        <div className="flex justify-between text-sm">
          <span className="text-arc-text-3">Shipping</span>
          <span className="text-arc-text-3">Free standard shipping</span>
        </div>
        <div className="flex justify-between text-lg font-bold pt-3 border-t border-arc-border-1">
          <span className="text-arc-text-1">Total</span>
          <span className="text-[#f77f00]">{fmt(subtotal)}</span>
        </div>
      </div>

      {/* Edit cart link */}
      <a href="/cart" className="inline-block text-sm text-arc-text-3 underline hover:text-arc-text-1 transition-colors">
        Edit Cart
      </a>
    </div>
  );
}
