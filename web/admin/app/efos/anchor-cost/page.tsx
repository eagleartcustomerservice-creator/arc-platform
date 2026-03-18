/**
 * EFOS Anchor Cost — Admin Page
 *
 * On-chain cost analytics dashboard:
 * total spend, avg cost per anchor, P95 cost, daily spend chart.
 */

import { AnchorCostKpis } from '../../../components/efos-print';

export const metadata = {
  title: 'Anchor Cost | ARC Admin',
  description: 'On-chain anchoring cost analytics — total spend, per-anchor cost, daily series',
};

export default function AnchorCostPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Anchor Cost Analytics
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            On-chain spend tracking for the anchoring pipeline.
            Total gas cost, per-anchor averages, P95 outliers, and daily spend trends.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <AnchorCostKpis />
      </div>

      {/* Footer Info */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
          <h3 className="font-semibold text-arc-text-1 mb-3">About Anchor Cost Analytics</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-text-1 font-medium">Total Spend</div>
              <div className="text-arc-text-2">
                Cumulative gas cost (in gwei) for all mined anchor transactions
                within the selected time window.
              </div>
            </div>
            <div>
              <div className="text-arc-text-1 font-medium">P95 Cost</div>
              <div className="text-arc-text-2">
                95th-percentile gas cost per anchor. Indicates the upper bound
                cost for most jobs, excluding extreme outliers.
              </div>
            </div>
            <div>
              <div className="text-arc-text-1 font-medium">Daily Spend</div>
              <div className="text-arc-text-2">
                Per-day gas spend (gwei) across all chains. Useful for identifying
                gas-price spikes and budgeting anchor batches.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
