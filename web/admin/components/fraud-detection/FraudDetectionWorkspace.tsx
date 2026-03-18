'use client';

import { useState } from 'react';
import { FraudConfigPanel } from './FraudConfigPanel';
import { FraudOperationsPanel } from './FraudOperationsPanel';
import { FraudReviewQueuePanel } from './FraudReviewQueuePanel';
import { FraudScansDashboard } from './FraudScansDashboard';
import { FraudStatistics } from './FraudStatistics';
import { DuplicateDetectionPanel } from './DuplicateDetectionPanel';
import { HighRiskArtworks } from './HighRiskArtworks';

export function FraudDetectionWorkspace() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedMasterId, setSelectedMasterId] = useState<string | null>(null);

  const refreshAll = () => setRefreshKey((current) => current + 1);

  return (
    <div className="space-y-12">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={refreshAll}
          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-4 py-2 text-sm font-semibold text-arc-text-1"
        >
          Refresh All Panels
        </button>
      </div>

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <FraudOperationsPanel
          selectedMasterId={selectedMasterId}
          onSelectMasterId={setSelectedMasterId}
          onMutation={refreshAll}
        />
        <FraudConfigPanel refreshKey={refreshKey} onMutation={refreshAll} />
      </section>

      <section>
        <FraudReviewQueuePanel refreshKey={refreshKey} onMutation={refreshAll} onSelectMasterId={setSelectedMasterId} />
      </section>

      <section>
        <FraudStatistics autoRefresh={true} refreshInterval={60000} refreshKey={refreshKey} />
      </section>

      <section>
        <HighRiskArtworks
          autoRefresh={true}
          refreshInterval={30000}
          refreshKey={refreshKey}
          onSelectMasterId={setSelectedMasterId}
        />
      </section>

      <section>
        <DuplicateDetectionPanel
          autoRefresh={true}
          refreshInterval={30000}
          refreshKey={refreshKey}
          onSelectMasterId={setSelectedMasterId}
        />
      </section>

      <section>
        <FraudScansDashboard
          autoRefresh={true}
          refreshInterval={15000}
          refreshKey={refreshKey}
          onSelectMasterId={setSelectedMasterId}
        />
      </section>
    </div>
  );
}
