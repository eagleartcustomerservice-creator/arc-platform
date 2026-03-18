/**
 * Signature Envelope Details
 *
 * Displays webhook receipt timeline and allows reducer replay for signed envelopes.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '../../lib/api-client';
import type { SignatureEnvelope } from '../../../shared/lib/types';

interface SignatureEnvelopeDetailsProps {
  envelope: SignatureEnvelope;
  autoRefresh?: boolean;
  refreshInterval?: number;
  onReplayCompleted?: () => void;
}

type WebhookReceipt = {
  receipt_id: string;
  provider: string;
  provider_event_id: string;
  envelope_id: string | null;
  payload_sha256: string;
  signature: string | null;
  received_at: string;
};

type WebhookEventsResponse = {
  ok: boolean;
  data: {
    envelope: SignatureEnvelope;
    events: WebhookReceipt[];
    pagination: {
      limit: number;
      offset: number;
      count: number;
    };
  };
};

type ReplayResponse = {
  ok: boolean;
  data: {
    envelope: SignatureEnvelope | null;
    reducer: {
      ok?: boolean;
      idempotent?: boolean;
      grants_issued?: number;
      [key: string]: unknown;
    };
  };
};

export function SignatureEnvelopeDetails({
  envelope,
  autoRefresh = true,
  refreshInterval = 20000,
  onReplayCompleted,
}: SignatureEnvelopeDetailsProps) {
  const [events, setEvents] = useState<WebhookReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [replaying, setReplaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchEvents = async () => {
    try {
      const response = await request<WebhookEventsResponse>(
        `/arc/licensing/signatures/${encodeURIComponent(envelope.envelope_id)}/webhook-events?limit=100&offset=0`,
      );
      if (response.ok && response.data?.events) {
        setEvents(response.data.events);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load webhook timeline');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchEvents();
    if (autoRefresh) {
      const timer = setInterval(fetchEvents, refreshInterval);
      return () => clearInterval(timer);
    }
  }, [envelope.envelope_id, autoRefresh, refreshInterval]);

  const replayEnabled = envelope.status === 'SIGNED' || envelope.status === 'SIGNED_REDUCED';

  const replayReducer = async () => {
    if (!replayEnabled) return;
    setReplaying(true);
    try {
      const response = await request<ReplayResponse>(
        `/arc/licensing/signatures/${encodeURIComponent(envelope.envelope_id)}/replay`,
        { method: 'POST' },
      );

      const reducer = response.data?.reducer ?? {};
      const grantsIssued = typeof reducer.grants_issued === 'number' ? reducer.grants_issued : 0;
      const isIdempotent = reducer.idempotent === true;

      if (isIdempotent) {
        setNotice('Replay completed (idempotent). No additional grants issued.');
      } else {
        setNotice(`Replay completed. Grants issued: ${grantsIssued}.`);
      }
      setError(null);
      onReplayCompleted?.();
      await fetchEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Replay failed');
      setNotice(null);
    } finally {
      setReplaying(false);
    }
  };

  return (
    <div className="mt-3 bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-3 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs text-arc-text-3">Envelope ID</div>
          <div className="text-xs font-mono text-arc-text-1">{envelope.envelope_id}</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={replayReducer}
            disabled={!replayEnabled || replaying}
            className="px-2.5 py-1.5 bg-arc-gold-1 hover:bg-arc-gold-1/90 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-50"
          >
            {replaying ? 'Replaying...' : 'Replay Reducer'}
          </button>
        </div>
      </div>

      {notice ? (
        <div className="text-xs text-arc-success bg-arc-success-dim border border-arc-success rounded-[var(--arc-radius-small)] px-2 py-1">
          {notice}
        </div>
      ) : null}

      {error ? (
        <div className="text-xs text-arc-danger bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-small)] px-2 py-1">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-2 animate-pulse">
          {[...Array(2)].map((_, idx) => (
            <div key={idx} className="h-8 bg-arc-bg-3 rounded-[var(--arc-radius-small)]" />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="text-xs text-arc-text-3">No webhook events recorded yet.</div>
      ) : (
        <div className="space-y-2 max-h-[220px] overflow-y-auto">
          {events.map((event) => (
            <div key={event.receipt_id} className="bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] px-3 py-2">
              <div className="text-xs text-arc-text-1 font-semibold">{event.provider} · {event.provider_event_id}</div>
              <div className="text-[11px] text-arc-text-3 mt-0.5">
                {new Date(event.received_at).toLocaleString()}
              </div>
              <div className="text-[11px] text-arc-text-3 mt-0.5 font-mono">
                sha256: {event.payload_sha256.slice(0, 16)}...
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
