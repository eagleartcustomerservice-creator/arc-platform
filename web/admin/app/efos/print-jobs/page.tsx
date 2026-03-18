/**
 * EFOS Print Jobs — List Page
 *
 * Displays all print jobs with counts chips for quick anchor-status filtering.
 * Chips: All | Anchored | Unanchored | per-chain breakdowns.
 */

import { PrintJobsList } from '../../../components/efos-print';

export const metadata = {
  title: 'EFOS Print Jobs | ARC Admin',
  description: 'Browse print jobs with anchor status counts — filter by chain, status, and attestation state',
};

export default function EfosPrintJobsPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            EFOS Print Jobs
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Browse and filter print jobs by pipeline status and chain anchor state.
            Click a chip for one-click ops views.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <PrintJobsList />
      </div>

      {/* Footer Info */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
          <h3 className="font-semibold text-arc-text-1 mb-3">About Job Counts</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-text-1 font-medium">Anchored</div>
              <div className="text-arc-text-2">
                Jobs with a chain transaction hash recorded on the attestation.
              </div>
            </div>
            <div>
              <div className="text-arc-text-1 font-medium">Unanchored</div>
              <div className="text-arc-text-2">
                Jobs awaiting on-chain commitment or without an attestation yet.
              </div>
            </div>
            <div>
              <div className="text-arc-text-1 font-medium">Per-Chain</div>
              <div className="text-arc-text-2">
                Breakdown by blockchain network — polygon, ethereum, etc.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
