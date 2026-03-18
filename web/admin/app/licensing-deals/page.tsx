/**
 * Licensing Deals Page
 *
 * CRM-lite pipeline for managing art licensing deals.
 */

'use client';

import { useState } from 'react';
import {
  DealMetrics,
  DealPipelineBoard,
  DealDetailPanel,
} from '../../components/licensing-deals';

export default function LicensingDealsPage() {
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);

  return (
    <div className="min-h-screen bg-arc-bg-1">
      {/* Header */}
      <div className="border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Licensing Deals
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Manage the full licensing pipeline from lead generation to signed contracts.
            Track deal progress, attach assets, set terms, and monitor the path from
            negotiation to active licensing rights.
          </p>
        </div>
      </div>

      {/* Dashboard */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Metrics */}
        <section>
          <DealMetrics autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Pipeline Board */}
        <section>
          <DealPipelineBoard
            autoRefresh={true}
            refreshInterval={30000}
            onSelectDeal={setSelectedDealId}
          />
        </section>

        {/* Deal Detail */}
        <section>
          <DealDetailPanel dealId={selectedDealId} />
        </section>
      </div>

      {/* Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6">
          <h3 className="font-semibold text-arc-text-1 mb-3">Deal Stages</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-text-2 font-medium">Pipeline</div>
              <div className="text-arc-text-1">LEAD &rarr; QUALIFIED &rarr; NEGOTIATION</div>
              <div className="text-xs text-arc-text-3 mt-1">Initial outreach through terms discussion</div>
            </div>
            <div>
              <div className="text-arc-text-2 font-medium">Closing</div>
              <div className="text-arc-text-1">LEGAL &rarr; SIGNING &rarr; ACTIVE</div>
              <div className="text-xs text-arc-text-3 mt-1">Contract review, e-sign, and activation</div>
            </div>
            <div>
              <div className="text-arc-text-2 font-medium">Lifecycle</div>
              <div className="text-arc-text-1">RENEWAL / CLOSED_WON / CLOSED_LOST</div>
              <div className="text-xs text-arc-text-3 mt-1">Renewal or final outcome tracking</div>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4">
            <h4 className="font-semibold text-arc-text-1 text-sm mb-2">Fee Models</h4>
            <div className="text-xs text-arc-text-2 space-y-1">
              <div><strong>FLAT:</strong> One-time license fee</div>
              <div><strong>SUBSCRIPTION:</strong> Recurring periodic payment</div>
              <div><strong>REVENUE_SHARE:</strong> Percentage of revenue (basis points)</div>
              <div><strong>PER_LOCATION:</strong> Fee per exhibition/display location</div>
            </div>
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4">
            <h4 className="font-semibold text-arc-text-1 text-sm mb-2">License Scopes</h4>
            <div className="text-xs text-arc-text-2 space-y-1">
              <div><strong>PRINT:</strong> Physical reproduction rights</div>
              <div><strong>DISPLAY:</strong> Exhibition and display rights</div>
              <div><strong>COMMERCIAL:</strong> Commercial use licensing</div>
              <div><strong>EDITORIAL:</strong> Editorial publication rights</div>
              <div><strong>DIGITAL:</strong> Digital distribution and display</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
