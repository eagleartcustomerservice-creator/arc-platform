/**
 * Deals — deal list + pipeline board + detail panel
 */

'use client';

import { useState } from 'react';
import { ClientDealsList } from '../../../components/ClientDealsList';
import { DealMetrics } from '../../../components/DealMetrics';
import { DealPipelineBoard } from '../../../components/DealPipelineBoard';
import { DealDetailPanel } from '../../../components/DealDetailPanel';

export default function DealsPage() {
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);

  return (
    <div className="p-10 space-y-10">
      <div>
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Deals</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Deal Pipeline</h1>
        <p className="text-sm text-arc-text-2 mt-2 max-w-xl">
          Track all licensing deals from lead generation through signed contracts.
          Select a deal to view full details, terms, and event history.
        </p>
      </div>

      <DealMetrics autoRefresh refreshInterval={60000} />

      <DealPipelineBoard
        autoRefresh
        refreshInterval={30000}
        onSelectDeal={setSelectedDealId}
      />

      {selectedDealId && (
        <DealDetailPanel dealId={selectedDealId} />
      )}

      <div className="border-t border-arc-border-1 pt-10">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-6">Your Deals</h2>
        <ClientDealsList />
      </div>
    </div>
  );
}
