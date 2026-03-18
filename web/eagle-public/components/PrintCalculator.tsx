'use client';

/**
 * PrintCalculator — Client-side static pricing estimator
 *
 * Rebuilt with Chroma input/card patterns.
 */

import { useState, useMemo } from 'react';
import { SectionHeading } from './SectionHeading';
import { Card } from './Card';

const SUBSTRATES = [
  { value: 'giclee-rag', label: 'Fine Art Cotton Rag', basePerSqIn: 0.018 },
  { value: 'giclee-baryta', label: 'Baryta Photo Paper', basePerSqIn: 0.016 },
  { value: 'canvas', label: 'Gallery-Wrap Canvas', basePerSqIn: 0.022 },
  { value: 'metal', label: 'ChromaLuxe Metal', basePerSqIn: 0.038 },
  { value: 'dibond', label: 'Aluminium Dibond', basePerSqIn: 0.032 },
  { value: 'acrylic', label: 'Acrylic Face-Mount', basePerSqIn: 0.045 },
  { value: 'standard', label: 'Standard Photo Paper', basePerSqIn: 0.008 },
];

const FINISHES = [
  { value: 'none', label: 'None / N/A', multiplier: 1.0 },
  { value: 'matte', label: 'Matte Coating', multiplier: 1.05 },
  { value: 'gloss', label: 'Gloss Coating', multiplier: 1.05 },
  { value: 'satin', label: 'Satin Coating', multiplier: 1.05 },
];

const QTY_TIERS = [
  { min: 1, max: 4, discount: 0 },
  { min: 5, max: 24, discount: 0.1 },
  { min: 25, max: 99, discount: 0.2 },
  { min: 100, max: 499, discount: 0.3 },
  { min: 500, max: Infinity, discount: 0.4 },
];

const inputClass =
  'w-full px-3 py-2 rounded-lg border border-arc-border-2 bg-arc-bg-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#f77f00]/40';

const labelClass = 'block text-xs text-arc-text-3 mb-1';

export function PrintCalculator() {
  const [width, setWidth] = useState(16);
  const [height, setHeight] = useState(20);
  const [substrate, setSubstrate] = useState('giclee-rag');
  const [finish, setFinish] = useState('none');
  const [qty, setQty] = useState(1);

  const estimate = useMemo(() => {
    const sub = SUBSTRATES.find((s) => s.value === substrate);
    const fin = FINISHES.find((f) => f.value === finish);
    if (!sub || !fin) return null;

    const sqIn = width * height;
    const base = sqIn * sub.basePerSqIn * fin.multiplier;
    const tier = QTY_TIERS.find((t) => qty >= t.min && qty <= t.max);
    const discount = tier ? tier.discount : 0;
    const unit = base * (1 - discount);
    const total = unit * qty;

    return { base, unit, total, discount, sqIn };
  }, [width, height, substrate, finish, qty]);

  return (
    <section className="border-t border-arc-border-1">
      <div className="mx-auto max-w-7xl px-6 py-16 sm:py-20 lg:px-8">
        <SectionHeading
          accent="Quick Estimate"
          title="Print Price Calculator"
          subtitle="Get an instant estimate. Final pricing may vary based on file specs and production requirements."
        />

        <div className="mt-10 grid gap-8 lg:grid-cols-2 lg:items-start">
          {/* Controls */}
          <Card>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="calc-w" className={labelClass}>Width (inches)</label>
                  <input
                    id="calc-w"
                    type="number"
                    min={1}
                    max={120}
                    value={width}
                    onChange={(e) => setWidth(Math.max(1, +e.target.value))}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="calc-h" className={labelClass}>Height (inches)</label>
                  <input
                    id="calc-h"
                    type="number"
                    min={1}
                    max={120}
                    value={height}
                    onChange={(e) => setHeight(Math.max(1, +e.target.value))}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="calc-sub" className={labelClass}>Substrate</label>
                <select
                  id="calc-sub"
                  value={substrate}
                  onChange={(e) => setSubstrate(e.target.value)}
                  className={inputClass}
                >
                  {SUBSTRATES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="calc-fin" className={labelClass}>Finish</label>
                <select
                  id="calc-fin"
                  value={finish}
                  onChange={(e) => setFinish(e.target.value)}
                  className={inputClass}
                >
                  {FINISHES.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="calc-qty" className={labelClass}>Quantity</label>
                <input
                  id="calc-qty"
                  type="number"
                  min={1}
                  max={9999}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, +e.target.value))}
                  className={inputClass}
                />
              </div>
            </div>
          </Card>

          {/* Result */}
          <Card highlight>
            {estimate && (
              <div className="space-y-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                  Estimate
                </h3>

                <dl className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <dt className="text-arc-text-2">{width}&quot; &times; {height}&quot; ({estimate.sqIn} sq in)</dt>
                    <dd className="font-medium text-arc-text-1">${estimate.base.toFixed(2)}</dd>
                  </div>

                  {estimate.discount > 0 && (
                    <div className="flex justify-between text-sm">
                      <dt className="text-emerald-400">Volume discount ({(estimate.discount * 100).toFixed(0)}% off)</dt>
                      <dd className="font-medium text-emerald-400">
                        &minus;${(estimate.base * estimate.discount).toFixed(2)}
                      </dd>
                    </div>
                  )}

                  <div className="flex justify-between text-sm">
                    <dt className="text-arc-text-2">Per unit</dt>
                    <dd className="font-medium text-arc-text-1">${estimate.unit.toFixed(2)}</dd>
                  </div>

                  {qty > 1 && (
                    <div className="flex justify-between text-sm">
                      <dt className="text-arc-text-2">&times; {qty} units</dt>
                      <dd className="font-medium text-arc-text-1">${estimate.total.toFixed(2)}</dd>
                    </div>
                  )}
                </dl>

                <div className="border-t border-arc-border-1 pt-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-semibold text-arc-text-1">Total</span>
                    <span className="text-2xl font-semibold text-[#f77f00] font-display">
                      ${estimate.total.toFixed(2)}
                    </span>
                  </div>
                </div>

                <p className="text-[10px] text-arc-text-3 leading-relaxed">
                  This is an estimate only. Final pricing depends on file specifications, colour profile requirements,
                  and production complexity. Contact us for a formal quote.
                </p>
              </div>
            )}
          </Card>
        </div>
      </div>
    </section>
  );
}
