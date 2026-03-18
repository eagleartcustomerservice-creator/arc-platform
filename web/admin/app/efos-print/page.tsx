/**
 * EFOS Print Job Dashboard Page
 *
 * Admin observability for the EFOS RIP pipeline.
 * Displays KPI cards, throughput sparklines, and strip event feed
 * with auto-refresh while a job is active.
 */

import { EfosPrintJobDashboard } from '../../components/efos-print';

export const metadata = {
  title: 'EFOS Print Dashboard | ARC Admin',
  description: 'Real-time RIP pipeline monitoring — strip rates, cache KPIs, ETA, and event feed',
};

export default function EfosPrintPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            EFOS Print Dashboard
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Real-time observability for the deterministic RIP pipeline.
            Enter a Job ID to view strip throughput, cache efficiency, progress, and ETA.
          </p>
        </div>
      </div>

      {/* Dashboard */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <EfosPrintJobDashboard autoRefresh={true} refreshInterval={2500} />
      </div>

      {/* Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-6">
          <h3 className="font-semibold text-arc-info mb-3">Dashboard Information</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-info font-medium">KPI Cards</div>
              <div className="text-arc-info">Status, progress, cache hit ratio, ETA</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">Strip Rate Charts</div>
              <div className="text-arc-info">Decode MiB/s, dither MPix/s, cache hit ratio</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">Event Feed</div>
              <div className="text-arc-info">Live strip events with type filtering</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
