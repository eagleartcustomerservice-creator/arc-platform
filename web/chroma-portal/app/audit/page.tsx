'use client';

/**
 * Audit Log Page
 *
 * Complete activity audit trail for admin accountability
 */

import { AuditLog } from '../../components/AuditLog';

export default function AuditPage() {
  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-arc-text-1">Activity Audit Log</h1>
        <p className="mt-2 text-arc-text-2">
          Complete audit trail of all administrative actions
        </p>
      </div>

      <AuditLog />

      {/* TODO: Add additional audit features */}
      {/* - Date range filtering */}
      {/* - Admin user filtering */}
      {/* - Resource type filtering */}
      {/* - Search by resource ID */}
      {/* - Export to PDF with signatures */}
      {/* - Compliance reports */}
    </div>
  );
}
