/**
 * EFOS FX Health — Admin Page
 *
 * Dual-source FX monitoring dashboard:
 * confidence grade, spread, staleness, incident status.
 */

import { FxHealthPanel } from '../../../components/efos-print';

export const metadata = {
  title: 'FX Health | ARC Admin',
  description: 'Dual-source FX monitoring — confidence grade, spread, staleness, incident status',
};

export default function FxHealthPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            FX Health
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Dual-source ETH/USD monitoring. Confidence grading, spread analysis,
            staleness detection, and automated incident raising.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <FxHealthPanel />
      </div>

      {/* Footer Info */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
          <h3 className="font-semibold text-arc-text-1 mb-3">About FX Health Monitoring</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-text-1 font-medium">Dual-Source Ingest</div>
              <div className="text-arc-text-2">
                Coinbase (primary) and CoinGecko (secondary) are polled every 60 seconds.
                Both quotes are persisted independently for audit trail.
              </div>
            </div>
            <div>
              <div className="text-arc-text-1 font-medium">Confidence Grade</div>
              <div className="text-arc-text-2">
                A (≤10 bps) → B (≤25 bps) → C (≤75 bps / partial) → D (&gt;75 bps / down).
                Pricing is blocked below the configured minimum confidence.
              </div>
            </div>
            <div>
              <div className="text-arc-text-1 font-medium">Incident Automation</div>
              <div className="text-arc-text-2">
                Divergence above 50 bps, provider staleness beyond 5 minutes, or
                complete outage automatically raises incidents in the SLA ledger.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
