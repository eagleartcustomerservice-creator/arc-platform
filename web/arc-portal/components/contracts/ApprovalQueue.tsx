/**
 * Approval Queue Component
 *
 * Pending approvals across all deals.
 */

'use client';

import { useState } from 'react';
import { DocumentStatusBadge } from './DocumentStatusBadge';

interface ApprovalQueueProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function ApprovalQueue({ autoRefresh: _autoRefresh = false, refreshInterval: _refreshInterval = 60000 }: ApprovalQueueProps) {
  const [_loading] = useState(false);

  // Note: There's no single "list all approvals" endpoint in the backend.
  // Approvals are per-deal. This component shows a placeholder until
  // a deal is selected, at which point DocumentWorkflow handles the workflow.

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Approval Queue</h2>
          <p className="text-sm text-arc-text-2 mt-1">Pending contract approvals</p>
        </div>
        <DocumentStatusBadge status="PENDING" size="md" />
      </div>

      <div className="text-center py-12">
        <div className="text-5xl mb-4">🔍</div>
        <p className="text-arc-text-2 text-lg">Approval workflow</p>
        <p className="text-arc-text-3 text-sm mt-2 max-w-md mx-auto">
          Contract approvals are managed per-deal. Select a deal from the Licensing Deals page,
          then use the Document Workflow to request and decide approvals before sending for signature.
        </p>
        <div className="mt-4 text-xs text-arc-text-3">
          Workflow: DRAFT → IN_REVIEW → APPROVED → SENT_FOR_SIGNATURE → SIGNED
        </div>
      </div>
    </div>
  );
}
