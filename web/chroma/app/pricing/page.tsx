'use client';

/**
 * Pricing Page
 *
 * Interactive pricing calculator, full tier table, ownership model comparison,
 * and rights summary.
 */

import { SectionHeading } from '../../components/SectionHeading';
import { PricingCalculator } from '../../components/PricingCalculator';
import { RightsSummary } from '../../components/RightsSummary';
import { ChromaButton } from '../../components/ChromaButton';
import { ARTWORK_TIERS, CAPTURE_LEVELS, OWNERSHIP_MODELS, formatCents, type CaptureLevel, type OwnershipModel } from '../../lib/pricing';

/* ── Full Price Table ─────────────────────────────────────────────────────────── */

const PRICE_MATRIX: Record<string, Record<OwnershipModel, Record<CaptureLevel, number>>> = {
  small:    { eagle_retained: { standard: 15000, pro: 30000 }, artist_buyout: { standard: 40000, pro: 65000 } },
  medium:   { eagle_retained: { standard: 25000, pro: 45000 }, artist_buyout: { standard: 60000, pro: 90000 } },
  large:    { eagle_retained: { standard: 40000, pro: 70000 }, artist_buyout: { standard: 85000, pro: 120000 } },
  oversize: { eagle_retained: { standard: 60000, pro: 100000 }, artist_buyout: { standard: 120000, pro: 180000 } },
};

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      {/* Header */}
      <SectionHeading
        title="Transparent Pricing"
        subtitle="Pricing based on artwork size, capture level, and your chosen ownership model. No hidden fees."
      />

      {/* Calculator */}
      <div className="mt-14 grid gap-10 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <PricingCalculator />
        </div>

        {/* Full Price Table */}
        <div className="lg:col-span-3">
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-arc-border-1 bg-arc-bg-3/50">
                    <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                      Size Tier
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-arc-text-3" colSpan={2}>
                      Eagle-Retained
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider text-arc-text-3" colSpan={2}>
                      Artist IP Buyout
                    </th>
                  </tr>
                  <tr className="border-b border-arc-border-1 bg-arc-bg-3/30">
                    <th className="px-4 py-2" />
                    <th className="px-4 py-2 text-center text-xs font-medium text-[#00b4d8]">Standard</th>
                    <th className="px-4 py-2 text-center text-xs font-medium text-arc-gold-1">Pro</th>
                    <th className="px-4 py-2 text-center text-xs font-medium text-[#00b4d8]">Standard</th>
                    <th className="px-4 py-2 text-center text-xs font-medium text-arc-gold-1">Pro</th>
                  </tr>
                </thead>
                <tbody>
                  {ARTWORK_TIERS.map((tier, i) => (
                    <tr
                      key={tier.name}
                      className={`border-b border-arc-border-1 last:border-0 ${i % 2 === 0 ? '' : 'bg-arc-bg-3/20'}`}
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-arc-text-1">{tier.label}</p>
                        <p className="text-xs text-arc-text-3">{tier.description}</p>
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-arc-text-1">
                        {formatCents(PRICE_MATRIX[tier.name].eagle_retained.standard)}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-arc-text-1">
                        {formatCents(PRICE_MATRIX[tier.name].eagle_retained.pro)}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-arc-text-1">
                        {formatCents(PRICE_MATRIX[tier.name].artist_buyout.standard)}
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-arc-text-1">
                        {formatCents(PRICE_MATRIX[tier.name].artist_buyout.pro)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Ownership Model Comparison */}
      <div className="mt-20">
        <SectionHeading
          title="Ownership Models"
          subtitle="Choose the rights model that best fits your goals. Both models include museum-grade capture and blockchain verification."
        />
        <div className="mt-10">
          <RightsSummary />
        </div>
      </div>

      {/* Capture Level Details */}
      <div className="mt-20">
        <SectionHeading
          title="Capture Levels"
          subtitle="Two tiers of digitization technology to match your requirements."
        />
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {(Object.entries(CAPTURE_LEVELS) as [CaptureLevel, typeof CAPTURE_LEVELS.standard][]).map(
            ([key, level]) => (
              <div
                key={key}
                className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6"
              >
                <h3 className={`text-lg font-bold ${key === 'pro' ? 'text-arc-gold-1' : 'text-[#00b4d8]'}`}>
                  {level.label}
                </h3>
                <p className="mt-2 text-sm text-arc-text-2">{level.description}</p>
                <ul className="mt-4 space-y-2">
                  {level.features.map((feature) => (
                    <li key={feature} className="flex items-center gap-2 text-sm text-arc-text-2">
                      <svg className="w-4 h-4 shrink-0 text-arc-success" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                      </svg>
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            ),
          )}
        </div>
      </div>

      {/* CTA */}
      <div className="mt-16 text-center">
        <ChromaButton href="/book" size="lg">
          Book Your Session
        </ChromaButton>
      </div>
    </div>
  );
}
