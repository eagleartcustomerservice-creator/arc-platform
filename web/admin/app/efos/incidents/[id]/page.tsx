/**
 * EFOS Incident Detail — Admin Page
 *
 * Displays a single SLA incident with full metadata, parsed details,
 * action buttons (Ack/Resolve), and drilldown links to the Jobs List.
 */

import { IncidentDetail } from '../../../../components/efos-print';

export const metadata = {
  title: 'Incident Detail | ARC Admin',
  description: 'View and manage a single SLA incident — acknowledge, resolve, and drill down into affected jobs',
};

export default async function IncidentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-8">
          <h1 className="text-2xl font-bold text-arc-text-1">
            Incident Detail
          </h1>
          <p className="text-sm text-arc-text-2 mt-1">
            Full incident view with metadata, timestamps, and management actions.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-8">
        <IncidentDetail incidentId={id} />
      </div>
    </div>
  );
}
