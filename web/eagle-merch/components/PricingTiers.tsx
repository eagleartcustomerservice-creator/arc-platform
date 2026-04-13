'use client';

import { useState, useEffect } from 'react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface PricingTier {
  label: string;
  minQty: number;
  maxQty: number | null;
  discount: number; // percentage
}

interface PricingTiersProps {
  basePriceCents: number;
  quantity: number;
}

export function PricingTiers({ basePriceCents, quantity }: PricingTiersProps) {
  const [tiers, setTiers] = useState<PricingTier[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API}/eagle/merch/pricing-tiers`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const list: PricingTier[] = json?.data?.tiers ?? json?.tiers ?? json?.data ?? [];
        if (!cancelled) setTiers(list);
      })
      .catch(() => {
        // Fallback default tiers
        if (!cancelled) {
          setTiers([
            { label: '1-9', minQty: 1, maxQty: 9, discount: 0 },
            { label: '10-24', minQty: 10, maxQty: 24, discount: 5 },
            { label: '25-49', minQty: 25, maxQty: 49, discount: 10 },
            { label: '50-99', minQty: 50, maxQty: 99, discount: 15 },
          ]);
        }
      });
    return () => { cancelled = true; };
  }, []);

  if (tiers.length === 0) return null;

  const formatPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;

  const activeTier = tiers.find(
    (t) => quantity >= t.minQty && (t.maxQty === null || quantity <= t.maxQty),
  );

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {tiers.map((tier) => {
        const isActive = activeTier === tier;
        const discountedCents = Math.round(basePriceCents * (1 - tier.discount / 100));
        return (
          <div
            key={tier.label}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              isActive
                ? 'bg-[#f77f00]/10 text-[#f77f00] border-[#f77f00]/40'
                : 'bg-arc-bg-2 text-arc-text-3 border-arc-border-1'
            }`}
          >
            <span className="font-semibold">{tier.label}</span>
            <span className="mx-1">&middot;</span>
            <span>{formatPrice(discountedCents)}</span>
            {tier.discount > 0 && (
              <span className="ml-1 opacity-70">(-{tier.discount}%)</span>
            )}
          </div>
        );
      })}

      {/* Request Quote for 100+ */}
      <div
        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
          quantity >= 100
            ? 'bg-[#f77f00]/10 text-[#f77f00] border-[#f77f00]/40'
            : 'bg-arc-bg-2 text-arc-text-3 border-arc-border-1 border-dashed'
        }`}
      >
        <span className="font-semibold">100+</span>
        <span className="mx-1">&middot;</span>
        <span>Request Quote</span>
      </div>
    </div>
  );
}
