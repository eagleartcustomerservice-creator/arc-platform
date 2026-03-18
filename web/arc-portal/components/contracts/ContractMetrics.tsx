/**
 * Contract Metrics Component
 *
 * Summary stats: templates, documents by status, pending approvals, signed.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { ContractTemplate } from '@arc/shared/lib/types';

interface ContractMetricsProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function ContractMetrics({ autoRefresh = false, refreshInterval = 60000 }: ContractMetricsProps) {
  const [templateCount, setTemplateCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const fetchMetrics = async () => {
    try {
      const res = await request<{ ok: boolean; data: { templates: ContractTemplate[]; total: number } }>(
        '/arc/licensing/templates',
      );
      if (res.ok && res.data) {
        setTemplateCount(res.data.templates?.length || res.data.total || 0);
      }
    } catch {
      // Non-critical
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetrics();
    if (autoRefresh) {
      const interval = setInterval(fetchMetrics, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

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
        <div className="text-3xl font-bold text-arc-info mt-1">--</div>
        <div className="text-xs text-arc-text-3 mt-1">Select a deal to view docs</div>
      </div>
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Pending Approvals</div>
        <div className="text-3xl font-bold text-arc-warning mt-1">--</div>
        <div className="text-xs text-arc-text-3 mt-1">Awaiting review</div>
      </div>
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Signed Contracts</div>
        <div className="text-3xl font-bold text-arc-success mt-1">--</div>
        <div className="text-xs text-arc-text-3 mt-1">Rights granted automatically</div>
      </div>
    </div>
  );
}
