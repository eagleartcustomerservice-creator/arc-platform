/**
 * EFOS SLA Incidents — Admin Page
 *
 * Displays the SLA incident ledger with status/severity chips,
 * incident list table, and acknowledge/resolve actions.
 */

import { Suspense } from 'react';
import { IncidentsPanel } from '../../../components/efos-print';

export const metadata = {
  title: 'SLA Incidents | ARC Admin',
  description: 'Monitor SLA violations for ready-but-unanchored print jobs — acknowledge, escalate, and resolve incidents',
};

export default function EfosIncidentsPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            SLA Incidents
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Track and manage SLA violations for ready-but-unanchored print jobs.
            The evaluator scans periodically and creates incidents when jobs exceed
            warning, critical, or severe thresholds.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <Suspense fallback={<div className="text-arc-text-2 text-sm">Loading incidents...</div>}>
          <IncidentsPanel />
        </Suspense>
      </div>

      {/* Footer Info */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
          <h3 className="font-semibold text-arc-text-1 mb-3">About SLA Thresholds</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-yellow-300 font-medium">Warning (1h)</div>
              <div className="text-arc-text-2">
                Job has been ready (manifest finalized) but unanchored for over 1 hour.
              </div>
            </div>
            <div>
              <div className="text-orange-300 font-medium">Critical (24h)</div>
              <div className="text-arc-text-2">
                Job has been ready but unanchored for over 24 hours — requires attention.
              </div>
            </div>
            <div>
              <div className="text-red-300 font-medium">Severe (7d)</div>
              <div className="text-arc-text-2">
                Job has been ready but unanchored for over 7 days — escalation required.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
