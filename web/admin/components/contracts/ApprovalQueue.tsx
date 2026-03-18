/**
 * Approval Queue Component
 *
 * Pending approvals across all deals.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';
import { DocumentStatusBadge } from './DocumentStatusBadge';

interface ApprovalQueueProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

type ApprovalQueueRow = {
  approval_id: string;
  deal_id: string;
  doc_id: string;
  approver_user_id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  comment: string | null;
  created_at: string;
  decided_at: string | null;
  deal_title: string;
  deal_stage: string;
  owner_user_id: string;
  client_id: string;
  organization_name: string | null;
  doc_status: string;
  doc_format: string;
  template_id: string | null;
  template_name: string | null;
};

export function ApprovalQueue({ autoRefresh = false, refreshInterval = 60000 }: ApprovalQueueProps) {
  const [approvals, setApprovals] = useState<ApprovalQueueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchQueue = async () => {
    try {
      const res = await request<{ ok: boolean; data: { approvals: ApprovalQueueRow[]; total: number } }>(
        '/arc/licensing/approvals?status=PENDING&limit=100',
      );
      if (res.ok && res.data) {
        setApprovals(res.data.approvals || []);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load approval queue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQueue();
    if (autoRefresh) {
      const interval = setInterval(fetchQueue, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const decide = async (approvalId: string, status: 'APPROVED' | 'REJECTED') => {
    setDeciding(approvalId);
    try {
      const comment = status === 'REJECTED'
        ? (window.prompt('Optional rejection comment') || undefined)
        : undefined;

      await request<{ ok: boolean }>(`/arc/licensing/approvals/${encodeURIComponent(approvalId)}`, {
        method: 'PATCH',
        body: { status, comment },
      });
      await fetchQueue();
    } catch {
      // Non-critical
    } finally {
      setDeciding(null);
    }
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Approval Queue</h2>
          <p className="text-sm text-arc-text-2 mt-1">Pending contract approvals across all deals</p>
        </div>
        <span className="inline-flex items-center gap-2">
          <DocumentStatusBadge status="PENDING" size="md" />
          <span className="text-sm text-arc-text-2">{approvals.length}</span>
        </span>
      </div>

      {loading ? (
        <div className="p-6 animate-pulse">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-16 bg-arc-bg-3 rounded-[var(--arc-radius-small)] mb-2" />
          ))}
        </div>
      ) : error ? (
        <div className="p-6">
          <p className="text-arc-danger font-semibold">Failed to load approvals</p>
          <p className="text-arc-text-3 text-sm mt-1">{error}</p>
        </div>
      ) : approvals.length === 0 ? (
        <div className="text-center py-12">
          <div className="text-5xl mb-4">✅</div>
          <p className="text-arc-text-2 text-lg">No pending approvals</p>
          <p className="text-arc-text-3 text-sm mt-2">
            All requested approvals have been processed.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-arc-border-1">
          {approvals.map((approval) => (
            <div key={approval.approval_id} className="px-6 py-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <DocumentStatusBadge status={approval.status} />
                  <span className="text-sm font-semibold text-arc-text-1 truncate">{approval.deal_title}</span>
                </div>
                <div className="text-xs text-arc-text-3 mt-1">
                  {approval.organization_name || approval.client_id} · stage {approval.deal_stage} · approver {approval.approver_user_id}
                </div>
                <div className="text-xs text-arc-text-3 mt-1 font-mono">
                  doc {approval.doc_id} · {approval.doc_format} · status {approval.doc_status}
                </div>
                <div className="text-xs text-arc-text-3 mt-1">
                  Requested {new Date(approval.created_at).toLocaleString()}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => decide(approval.approval_id, 'APPROVED')}
                  disabled={deciding === approval.approval_id}
                  className="px-3 py-1.5 bg-arc-success hover:bg-arc-success/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50"
                >
                  Approve
                </button>
                <button
                  onClick={() => decide(approval.approval_id, 'REJECTED')}
                  disabled={deciding === approval.approval_id}
                  className="px-3 py-1.5 bg-arc-danger hover:bg-arc-danger/90 text-white text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
