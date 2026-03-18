'use client';

import { useLicensingDiscovery } from '../../hooks/useLicensingDiscovery';
import { LicensingRightsTable } from '../../components/licensing/LicensingRightsTable';
import { LicensingStatsBar } from '../../components/licensing/LicensingStatsBar';
import { LicensingFilters } from '../../components/licensing/LicensingFilters';
import { RecentDeals } from '../../components/licensing/RecentDeals';

export default function LicensingPage() {
  const { rights, total, stats, deals, isLoading, error, setFilters } = useLicensingDiscovery();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Licensing Discovery</h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Explore available licensing rights across the ARC platform.
          {total > 0 && <span className="text-arc-text-2"> {total} active rights found.</span>}
        </p>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <LicensingStatsBar stats={stats} />
      <LicensingFilters onApply={setFilters} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <LicensingRightsTable rights={rights} isLoading={isLoading} />
        </div>
        <div>
          <RecentDeals deals={deals} />
        </div>
      </div>
    </div>
  );
}
