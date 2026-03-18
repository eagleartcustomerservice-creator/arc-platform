'use client';

import { useCulturalLeaderboard } from '../../hooks/useCulturalSignal';
import { CulturalLeaderboard } from '../../components/cultural/CulturalLeaderboard';
import { PartnersList } from '../../components/cultural/PartnersList';

export default function CulturalSignalPage() {
  const { entries, partners, isLoading, error } = useCulturalLeaderboard(30);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Cultural Signal</h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Cultural significance rankings across exhibition, quality, community, institutional, and market dimensions.
        </p>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Cultural Leaderboard</h2>
          <CulturalLeaderboard entries={entries} isLoading={isLoading} />
        </div>
        <div>
          <PartnersList partners={partners} />
        </div>
      </div>
    </div>
  );
}
