/**
 * Asset Passports Page
 *
 * Unified asset provenance, rights, utility, and commerce view.
 */

'use client';

import { useState } from 'react';
import { configureApi } from '@arc/shared/lib/api-client';
import { PassportSearch, PassportViewer } from '../../components/asset-passports';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function AssetPassportsPage() {
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);

  return (
    <div className="min-h-screen bg-arc-bg-1">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Asset Passports
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            The canonical view of any asset in the ARC system. Each passport composes
            trust provenance, effective rights, utility milestones, derivative status,
            and commerce data into a single unified document.
          </p>
        </div>
      </div>

      {/* Dashboard */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-8">
        {/* Search */}
        <section>
          <PassportSearch onSelect={setSelectedAssetId} />
        </section>

        {/* Passport Viewer */}
        <section>
          <PassportViewer assetId={selectedAssetId} />
        </section>
      </div>

      {/* Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-warning-dim border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6">
          <h3 className="font-semibold text-arc-warning mb-3">Passport Composition</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-gold-1 font-medium">Trust Layer</div>
              <div className="text-arc-text-2">Provenance class + evidence chain</div>
              <div className="text-xs text-arc-text-3 mt-1">CHROMA_CAPTURED &gt; ARTIST_VERIFIED &gt; UNVERIFIED</div>
            </div>
            <div>
              <div className="text-arc-gold-1 font-medium">Rights Layer</div>
              <div className="text-arc-text-2">Effective grants + availability flags</div>
              <div className="text-xs text-arc-text-3 mt-1">PRINT, DISPLAY, COMMERCIAL, EDITORIAL, DIGITAL</div>
            </div>
            <div>
              <div className="text-arc-gold-1 font-medium">Utility Layer</div>
              <div className="text-arc-text-2">Calendar milestones + token hold-duration</div>
              <div className="text-xs text-arc-text-3 mt-1">PRINT_BUY, LICENSE_TIER_A/B, COLLECTOR_PERKS</div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-arc-info-dim border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4">
          <h4 className="font-semibold text-arc-info text-sm mb-2">View Modes</h4>
          <div className="text-xs text-arc-text-2 space-y-1">
            <div><strong className="text-arc-text-1">Internal (admin):</strong> Full passport with evidence details, actor IDs, and audit trail</div>
            <div><strong className="text-arc-text-1">Public (marketplace):</strong> Redacted view — no actor IDs, no evidence internals, no download URLs</div>
          </div>
        </div>
      </div>
    </div>
  );
}
