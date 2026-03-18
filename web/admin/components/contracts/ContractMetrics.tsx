/**
 * Contract Metrics Component
 *
 * Summary stats: templates, documents by status, pending approvals, signed.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';
import type { ContractMetricsResponse, ContractSnapshotResponse } from './types';

interface ContractMetricsProps {
  dealId?: string | null;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function ContractMetrics({ dealId = null, autoRefresh = false, refreshInterval = 60000 }: ContractMetricsProps) {
  const [templateCount, setTemplateCount] = useState(0);
  const [documentCount, setDocumentCount] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [signedContracts, setSignedContracts] = useState(0);
  const [loading, setLoading] = useState(true);

  const fetchMetrics = async () => {
    try {
      if (dealId) {
        const snapshot = await request<ContractSnapshotResponse>(
          `/arc/licensing/deals/${encodeURIComponent(dealId)}/contract-snapshot?events_limit=1&events_offset=0&approvals_limit=1&approvals_offset=0`,
        );
        if (snapshot.ok && snapshot.data?.contracts?.metrics) {
          const metrics = snapshot.data.contracts.metrics;
          setTemplateCount(metrics.templates.active ?? 0);
          setDocumentCount(metrics.documents.total ?? 0);
          setPendingApprovals(metrics.approvals.pending ?? 0);
          setSignedContracts((metrics.signatures.signed ?? 0) + (metrics.signatures.signed_reduced ?? 0));
        }
      } else {
        const global = await request<ContractMetricsResponse>('/arc/licensing/metrics');
        if (global.ok && global.data?.metrics) {
          const metrics = global.data.metrics;
          setTemplateCount(metrics.templates.active ?? 0);
          setDocumentCount(metrics.documents.total ?? 0);
          setPendingApprovals(metrics.approvals.pending ?? 0);
          setSignedContracts((metrics.signatures.signed ?? 0) + (metrics.signatures.signed_reduced ?? 0));
        }
      }
    } catch {
      // Non-critical
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchMetrics();
    if (autoRefresh) {
      const interval = setInterval(fetchMetrics, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [dealId, autoRefresh, refreshInterval]);

  if (loading) {
    return (
      <div className="grid grid-cols-4 gap-4 animate-pulse">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-24 bg-arc-bg-3 rounded-[var(--arc-radius-small)]" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Templates</div>
        <div className="text-3xl font-bold text-arc-text-1 mt-1">{templateCount}</div>
        <div className="text-xs text-arc-text-3 mt-1">Active contract templates</div>
      </div>
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Documents</div>
        <div className="text-3xl font-bold text-arc-info mt-1">{documentCount}</div>
        <div className="text-xs text-arc-text-3 mt-1">{dealId ? 'Selected deal scope' : 'Global contracts scope'}</div>
      </div>
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Pending Approvals</div>
        <div className="text-3xl font-bold text-arc-warning mt-1">{pendingApprovals}</div>
        <div className="text-xs text-arc-text-3 mt-1">Awaiting review</div>
      </div>
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Signed Contracts</div>
        <div className="text-3xl font-bold text-arc-success mt-1">{signedContracts}</div>
        <div className="text-xs text-arc-text-3 mt-1">Rights granted automatically</div>
      </div>
    </div>
  );
}
