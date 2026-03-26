'use client';

import { useState, useEffect, useCallback } from 'react';
import { MerchHeader } from '../../components/MerchHeader';
import { MerchFooter } from '../../components/MerchFooter';
import { CartItemCard } from '../../components/CartItemCard';
import { getCart, updateQuantity, removeFromCart, getCartCount, getCartTotal } from '../../lib/cart';
import type { CartItem } from '../../lib/cart';

function formatDollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function CartPage() {
  const [items, setItems] = useState<CartItem[]>([]);
  const [cartCount, setCartCount] = useState(0);

  const refresh = useCallback(() => {
    setItems(getCart());
    setCartCount(getCartCount());
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function handleUpdateQuantity(templateId: string, size: string, qty: number) {
    updateQuantity(templateId, size, qty);
    refresh();
  }

  function handleRemove(templateId: string, size: string) {
    removeFromCart(templateId, size);
    refresh();
  }

  const subtotal = getCartTotal();
  const isEmpty = items.length === 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#0E0F14]">
      <MerchHeader cartCount={cartCount} />

      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <h1 className="text-2xl font-bold text-arc-text-1 mb-8">Your Cart</h1>

        {isEmpty ? (
          <div className="text-center py-20">
            <svg
              className="mx-auto mb-4"
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#d1d5db"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <path d="M16 10a4 4 0 01-8 0" />
            </svg>
            <p className="text-arc-text-3 mb-4">Your cart is empty</p>
            <a
              href="/"
              className="inline-block px-6 py-2.5 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold transition-colors"
            >
              Browse Products
            </a>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Cart items */}
            <div className="space-y-3">
              {items.map((item, idx) => (
                <CartItemCard
                  key={`${item.templateId}-${item.size}-${idx}`}
                  item={item}
                  onUpdateQuantity={(qty) => handleUpdateQuantity(item.templateId, item.size, qty)}
                  onRemove={() => handleRemove(item.templateId, item.size)}
                />
              ))}
            </div>

            {/* Summary */}
            <div className="bg-arc-bg-2 rounded-xl border border-arc-border-1 p-6 space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-arc-text-3">Subtotal</span>
                <span className="text-arc-text-1 font-medium">{formatDollars(subtotal)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-arc-text-3">Shipping</span>
                <span className="text-arc-text-3 italic">Calculated at checkout</span>
              </div>
              <div className="flex justify-between text-lg font-bold pt-3 border-t border-arc-border-1">
                <span className="text-arc-text-1">Total</span>
                <span className="text-[#f77f00]">{formatDollars(subtotal)}</span>
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <a
                href="/checkout"
                className="flex-1 py-3 rounded-xl bg-[#f77f00] hover:bg-[#f99d2a] text-black font-semibold text-center transition-colors block shadow-[0_0_20px_rgba(247,127,0,0.2)]"
              >
                Proceed to Checkout
              </a>
              <a
                href="/"
                className="flex-1 py-3 rounded-xl border border-arc-border-2 text-arc-text-2 font-semibold text-center hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
              >
                Continue Shopping
              </a>
            </div>
          </div>
        )}
      </div>

      <MerchFooter />
    </div>
  );
}
