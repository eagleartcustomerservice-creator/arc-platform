/**
 * EFOS Derivative Jobs — List Page
 */

import DerivativesListDashboard from '../../../components/efos-derivative/DerivativesListDashboard';

export const metadata = {
  title: 'EFOS Derivative Jobs | ARC Admin',
  description: 'Manage and monitor EFOS derivative resize jobs — progress, Merkle proofs, and tile verification',
};

export default function EfosDerivativesPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            EFOS Derivative Jobs
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Monitor resize derivative jobs — track tile rendering progress,
            verify Merkle root integrity, and manage job lifecycle.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <DerivativesListDashboard />
      </div>

      {/* Footer info */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
          <h3 className="font-semibold text-arc-text-1 mb-3">About EFOS Derivatives</h3>
          <p className="text-sm text-arc-text-2 leading-relaxed">
            Each derivative job represents a deterministic resize of a master image asset.
            Jobs are queued and processed by the scheduler. Tile hashes are accumulated into
            a Merkle tree — the root hash provides a compact proof of full image integrity.
            Use the detail view to verify individual tile inclusion proofs.
          </p>
        </div>
      </div>
    </div>
  );
}
