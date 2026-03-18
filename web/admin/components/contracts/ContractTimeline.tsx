/**
 * Contract Timeline Component
 *
 * Deal-scoped contract activity stream using the contract snapshot endpoint.
 */

'use client';

import { useEffect, useMemo, useState } from 'react';
import { request } from '../../lib/api-client';
import type { ContractEvent } from '../../../shared/lib/types';
import type { ContractSnapshotResponse } from './types';

interface ContractTimelineProps {
  dealId: string | null;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

function payloadSummary(payloadJson: string | null): string | null {
  if (!payloadJson) return null;
  try {
    const parsed = JSON.parse(payloadJson) as Record<string, unknown>;
    const entries = Object.entries(parsed);
    if (entries.length === 0) return null;
    return entries.slice(0, 4).map(([k, v]) => `${k}: ${String(v)}`).join(', ');
  } catch {
    return payloadJson;
  }
}

export function ContractTimeline({ dealId, autoRefresh = false, refreshInterval = 30000 }: ContractTimelineProps) {
  const [events, setEvents] = useState<ContractEvent[]>([]);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  const fetchTimeline = async () => {
    if (!dealId) return;
    try {
      const snapshot = await request<ContractSnapshotResponse>(
        `/arc/licensing/deals/${encodeURIComponent(dealId)}/contract-snapshot?events_limit=100&events_offset=0&approvals_limit=1&approvals_offset=0`,
      );
      if (snapshot.ok && snapshot.data?.contracts) {
        setEvents(snapshot.data.contracts.events || []);
        setEventsTotal(snapshot.data.contracts.events_total ?? 0);
      }
    } catch {
      // Non-critical
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dealId) {
      setEvents([]);
      setEventsTotal(0);
      return;
    }

    setLoading(true);
    fetchTimeline();

    if (autoRefresh) {
      const timer = setInterval(fetchTimeline, refreshInterval);
      return () => clearInterval(timer);
    }
  }, [dealId, autoRefresh, refreshInterval]);

  const sorted = useMemo(
    () => [...events].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [events],
  );

  if (!dealId) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-10 text-center">
        <p className="text-arc-text-2 text-lg">Select a deal to view contract timeline</p>
        <p className="text-arc-text-3 text-sm mt-2">Timeline is scoped to the selected deal.</p>
      </div>
    );
  }

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Contract Timeline</h2>
          <p className="text-sm text-arc-text-2 mt-1">Deal-scoped contract events</p>
        </div>
        <span className="px-3 py-1 bg-arc-info-dim text-arc-info text-sm font-semibold rounded-[var(--arc-radius-pill)]">
          {events.length} / {eventsTotal}
        </span>
      </div>

      {loading ? (
        <div className="p-6 animate-pulse">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-14 bg-arc-bg-3 rounded-[var(--arc-radius-small)] mb-2" />
          ))}
        </div>
      ) : sorted.length === 0 ? (
        <div className="text-center py-10 text-arc-text-3 text-sm">No contract events recorded for this deal.</div>
      ) : (
        <div className="divide-y divide-arc-border-1 max-h-[420px] overflow-y-auto">
          {sorted.map((event) => {
            const summary = payloadSummary(event.payload_json);
            return (
              <div key={event.event_id} className="px-6 py-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="text-sm font-semibold text-arc-text-1">{event.event_type.replace(/_/g, ' ')}</div>
                  <div className="text-xs text-arc-text-3">{new Date(event.created_at).toLocaleString()}</div>
                </div>
                {event.actor_user_id ? (
                  <div className="text-xs text-arc-text-3 mt-1">Actor: {event.actor_user_id}</div>
                ) : null}
                {summary ? (
                  <div className="text-xs text-arc-text-2 mt-1 font-mono truncate">{summary}</div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
