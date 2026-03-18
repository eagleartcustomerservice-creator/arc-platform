/**
 * EFOS Anchoring KPIs — Admin Page
 *
 * Global anchoring performance dashboard:
 * stuck rate, avg bumps, avg time-to-confirm, cost per anchor, failure modes.
 */

import { AnchoringKpis } from '../../../components/efos-print';

export const metadata = {
  title: 'Anchoring KPIs | ARC Admin',
  description: 'Live anchoring performance metrics — stuck rate, confirm times, bump counts, decision distribution',
};

export default function AnchoringKpisPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Anchoring KPIs
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Live performance metrics for the on-chain anchoring pipeline.
            Stuck rate, average confirm time, bump counts, and decision distribution.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <AnchoringKpis />
      </div>

      {/* Footer Info */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
          <h3 className="font-semibold text-arc-text-1 mb-3">About Anchoring KPIs</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-text-1 font-medium">Stuck Rate</div>
              <div className="text-arc-text-2">
                Percentage of active (non-prepared) jobs still in submitted state.
                High values indicate network congestion or fee-policy issues.
              </div>
            </div>
            <div>
              <div className="text-arc-text-1 font-medium">Avg Confirm Time</div>
              <div className="text-arc-text-2">
                Average seconds from submitted → confirmed across all confirmed jobs.
                Includes time spent on fee bumps and rebroadcasts.
              </div>
            </div>
            <div>
              <div className="text-arc-text-1 font-medium">Decision Distribution</div>
              <div className="text-arc-text-2">
                Breakdown of supervisor decisions: wait, rebroadcast, replace,
                raise_incident, confirm, fail.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
