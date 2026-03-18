'use client';

/**
 * PricingCalculator — Interactive artwork dimension/tier/model calculator
 *
 * Real-time price display based on width, height, capture level, and ownership model.
 */

import { useState, useMemo } from 'react';
import {
  calculatePrice,
  CAPTURE_LEVELS,
  OWNERSHIP_MODELS,
  type CaptureLevel,
  type OwnershipModel,
} from '../lib/pricing';

export function PricingCalculator() {
  const [width, setWidth] = useState(24);
  const [height, setHeight] = useState(18);
  const [captureLevel, setCaptureLevel] = useState<CaptureLevel>('standard');
  const [ownershipModel, setOwnershipModel] = useState<OwnershipModel>('eagle_retained');

  const result = useMemo(
    () => calculatePrice(width, height, captureLevel, ownershipModel),
    [width, height, captureLevel, ownershipModel],
  );

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6 sm:p-8">
      <h3 className="text-lg font-semibold text-arc-text-1">Price Calculator</h3>
      <p className="mt-1 text-sm text-arc-text-3">Enter your artwork dimensions to get an instant quote.</p>

      {/* Dimensions */}
      <div className="mt-6 grid grid-cols-2 gap-4">
        <div>
          <label htmlFor="calc-width" className="block text-xs font-medium text-arc-text-2 mb-1.5">
            Width (inches)
          </label>
          <input
            id="calc-width"
            type="number"
            min={1}
            max={200}
            value={width}
            onChange={(e) => setWidth(Math.max(1, Number(e.target.value)))}
            className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-3 py-2 text-sm text-arc-text-1 focus:border-[#00b4d8] focus:outline-none focus:ring-1 focus:ring-[#00b4d8]"
          />
        </div>
        <div>
          <label htmlFor="calc-height" className="block text-xs font-medium text-arc-text-2 mb-1.5">
            Height (inches)
          </label>
          <input
            id="calc-height"
            type="number"
            min={1}
            max={200}
            value={height}
            onChange={(e) => setHeight(Math.max(1, Number(e.target.value)))}
            className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-3 py-2 text-sm text-arc-text-1 focus:border-[#00b4d8] focus:outline-none focus:ring-1 focus:ring-[#00b4d8]"
          />
        </div>
      </div>

      {/* Capture Level */}
      <div className="mt-5">
        <label className="block text-xs font-medium text-arc-text-2 mb-2">Capture Level</label>
        <div className="grid grid-cols-2 gap-3">
          {(Object.entries(CAPTURE_LEVELS) as [CaptureLevel, typeof CAPTURE_LEVELS.standard][]).map(
            ([key, level]) => (
              <button
                key={key}
                onClick={() => setCaptureLevel(key)}
                className={`rounded-[var(--arc-radius-card)] border p-3 text-left transition-all ${
                  captureLevel === key
                    ? 'border-[#00b4d8] bg-[#00b4d8]/5 ring-1 ring-[#00b4d8]'
                    : 'border-arc-border-1 bg-arc-bg-3 hover:border-arc-border-2'
                }`}
              >
                <p className={`text-sm font-semibold ${captureLevel === key ? 'text-[#00b4d8]' : 'text-arc-text-1'}`}>
                  {level.label}
                </p>
                <p className="mt-0.5 text-xs text-arc-text-3">{level.description}</p>
              </button>
            ),
          )}
        </div>
      </div>

      {/* Ownership Model */}
      <div className="mt-5">
        <label className="block text-xs font-medium text-arc-text-2 mb-2">Ownership Model</label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {(Object.entries(OWNERSHIP_MODELS) as [OwnershipModel, typeof OWNERSHIP_MODELS.eagle_retained][]).map(
            ([key, model]) => (
              <button
                key={key}
                onClick={() => setOwnershipModel(key)}
                className={`rounded-[var(--arc-radius-card)] border p-3 text-left transition-all ${
                  ownershipModel === key
                    ? 'border-[#00b4d8] bg-[#00b4d8]/5 ring-1 ring-[#00b4d8]'
                    : 'border-arc-border-1 bg-arc-bg-3 hover:border-arc-border-2'
                }`}
              >
                <p className={`text-sm font-semibold ${ownershipModel === key ? 'text-[#00b4d8]' : 'text-arc-text-1'}`}>
                  {model.shortLabel}
                </p>
                <p className="mt-0.5 text-xs text-arc-text-3 line-clamp-2">{model.description}</p>
              </button>
            ),
          )}
        </div>
      </div>

      {/* Result */}
      <div className="mt-6 rounded-[var(--arc-radius-card)] border border-[#00b4d8]/20 bg-[#00b4d8]/5 p-5">
        <div className="flex items-baseline justify-between">
          <div>
            <p className="text-xs font-medium text-arc-text-3">Estimated Price</p>
            <p className="mt-1 text-3xl font-bold text-[#00b4d8] font-display">{result.priceFormatted}</p>
          </div>
          <div className="text-right">
            <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-[#00b4d8]/20 bg-arc-bg-2 px-2 py-0.5 text-xs font-medium text-arc-text-2">
              {result.tier.label}
            </span>
          </div>
        </div>
        <p className="mt-2 text-xs text-arc-text-3">
          {width}&quot; &times; {height}&quot; &mdash; {result.tier.description} &mdash;{' '}
          {CAPTURE_LEVELS[captureLevel].label} &mdash;{' '}
          {OWNERSHIP_MODELS[ownershipModel].shortLabel}
        </p>
      </div>
    </div>
  );
}
