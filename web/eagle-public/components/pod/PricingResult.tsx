'use client';

/**
 * PricingResult — Displays live pricing from the print API
 *
 * Uses Card highlight pattern from Chroma.
 */

import { Card } from '../Card';
import { Badge } from '../Badge';
import type { PriceResult } from '../../lib/printApi';

interface PricingResultProps {
  price: PriceResult | null;
  loading: boolean;
  error: string;
}

export function PricingResult({ price, loading, error }: PricingResultProps) {
  return (
    <div className="space-y-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
        Price Estimate
      </h3>

      <Card highlight>
        {loading && (
          <div className="flex items-center justify-center py-8">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#f77f00] border-t-transparent" />
            <span className="ml-3 text-sm text-arc-text-2">Calculating…</span>
          </div>
        )}

        {error && !loading && (
          <div className="py-8 text-center">
            <p className="text-sm text-red-400">{error}</p>
            <p className="mt-1 text-xs text-arc-text-3">
              Try selecting a different size or paper combination.
            </p>
          </div>
        )}

        {!loading && !error && !price && (
          <div className="py-8 text-center">
            <p className="text-sm text-arc-text-2">
              Select a size and paper to see pricing.
            </p>
          </div>
        )}

        {!loading && !error && price && (
          <div className="space-y-4">
            <dl className="space-y-2">
              <div className="flex justify-between text-sm">
                <dt className="text-arc-text-2">Unit Price</dt>
                <dd className="font-medium text-arc-text-1">
                  ${price.unit_price_usd.toFixed(2)}
                </dd>
              </div>

              {price.quantity > 1 && (
                <div className="flex justify-between text-sm">
                  <dt className="text-arc-text-2">&times; {price.quantity} units</dt>
                  <dd className="font-medium text-arc-text-1">
                    ${price.total_price_usd.toFixed(2)}
                  </dd>
                </div>
              )}
            </dl>

            <div className="border-t border-arc-border-1 pt-4">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold text-arc-text-1">Total</span>
                <span className="text-2xl font-semibold text-[#f77f00] font-display">
                  ${price.total_price_usd.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Badge color="green">Live Price</Badge>
              <span className="text-[10px] text-arc-text-3">
                Calculated from current production rates
              </span>
            </div>

            <p className="text-[10px] text-arc-text-3 leading-relaxed">
              This is an estimate based on current production rates. Final pricing may vary depending
              on file specifications, colour profile requirements, and finishing options.
            </p>
          </div>
        )}
      </Card>
    </div>
  );
}
