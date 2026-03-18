'use client';

import { useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useApi } from '@arc/shared/hooks/useApi';
import { Button } from '@arc/shared/components/Button';
import { Card } from '@arc/shared/components/Card';
import { StatusBadge } from '@arc/shared/components/StatusBadge';
import { ConfirmDialog } from '@arc/shared/components/Dialog';
import { Skeleton } from '@arc/shared/components/Skeleton';
import { devApi } from '../../../lib/api';
import type { SupportTicket, TicketPriority } from '../../../lib/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function priorityColor(priority: TicketPriority): string {
  switch (priority) {
    case 'urgent': return 'bg-arc-danger-dim text-arc-danger';
    case 'high': return 'bg-arc-warning-dim text-arc-warning';
    case 'normal': return 'bg-arc-info-dim text-arc-info';
    case 'low': return 'bg-arc-bg-3 text-arc-text-3';
  }
}

function categoryLabel(cat: string): string {
  const map: Record<string, string> = {
    api: 'API',
    billing: 'Billing',
    technical: 'Technical',
    feature_request: 'Feature Request',
    bug_report: 'Bug Report',
  };
  return map[cat] ?? cat;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function TicketDetailPage() {
  const params = useParams();
  const router = useRouter();
  const ticketId = params.ticketId as string;

  const [showResolveConfirm, setShowResolveConfirm] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  const {
    data: ticket,
    isLoading,
    error,
    refetch,
  } = useApi<SupportTicket>(
    () => devApi.getTicket(ticketId),
    [ticketId],
  );

  const handleResolve = useCallback(async () => {
    await devApi.updateTicketStatus(ticketId, 'resolved');
    refetch();
  }, [ticketId, refetch]);

  const handleClose = useCallback(async () => {
    await devApi.updateTicketStatus(ticketId, 'closed');
    refetch();
  }, [ticketId, refetch]);

  // ── Loading state ────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton width="120px" height="1rem" />
        <Skeleton width="300px" height="1.75rem" className="mb-2" />
        <div className="flex gap-2">
          <Skeleton width="80px" height="1.5rem" variant="rectangular" />
          <Skeleton width="80px" height="1.5rem" variant="rectangular" />
          <Skeleton width="80px" height="1.5rem" variant="rectangular" />
        </div>
        <Skeleton variant="rectangular" height="200px" />
      </div>
    );
  }

  // ── Error / not found ────────────────────────────────────────────────
  if (error || !ticket) {
    return (
      <div className="space-y-4">
        <Link
          href="/support"
          className="inline-flex items-center gap-1 text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          Back to Support
        </Link>
        <Card padding="md">
          <p className="text-sm text-arc-danger">{error || 'Ticket not found'}</p>
        </Card>
      </div>
    );
  }

  const canAct = ticket.status === 'open' || ticket.status === 'in_progress' || ticket.status === 'waiting_response';

  return (
    <div className="space-y-6 max-w-3xl">
      {/* ── Back link ───────────────────────────────────────────── */}
      <Link
        href="/support"
        className="inline-flex items-center gap-1 text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        Back to Support
      </Link>

      {/* ── Header ──────────────────────────────────────────────── */}
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 mb-2">
          {ticket.subject}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={ticket.status} size="md" />
          <span className={`inline-flex items-center px-2.5 py-1 text-[0.75rem] font-medium rounded-[var(--arc-radius-pill)] ${priorityColor(ticket.priority)}`}>
            {ticket.priority}
          </span>
          <span className="inline-flex items-center px-2.5 py-1 text-[0.75rem] font-medium rounded-[var(--arc-radius-pill)] bg-arc-bg-3 text-arc-text-3 border border-arc-border-1">
            {categoryLabel(ticket.category)}
          </span>
        </div>
      </div>

      {/* ── Meta info ───────────────────────────────────────────── */}
      <div className="flex items-center gap-4 text-xs text-arc-text-3">
        <span>Created: {formatDate(ticket.created_at)}</span>
        <code className="font-mono bg-arc-bg-3 px-2 py-0.5 rounded-[var(--arc-radius-small)]">
          {ticket.ticket_id}
        </code>
      </div>

      {/* ── Description ─────────────────────────────────────────── */}
      <Card padding="md">
        <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider mb-2">
          Description
        </p>
        <div className="text-sm text-arc-text-2 whitespace-pre-wrap leading-relaxed">
          {ticket.description}
        </div>
      </Card>

      {/* ── Resolution notes ────────────────────────────────────── */}
      {ticket.resolution_notes && (
        <Card padding="md" className="border-arc-success/30">
          <p className="text-[0.6875rem] font-medium text-arc-success uppercase tracking-wider mb-2">
            Resolution Notes
          </p>
          <div className="text-sm text-arc-text-2 whitespace-pre-wrap leading-relaxed">
            {ticket.resolution_notes}
          </div>
        </Card>
      )}

      {/* ── Timeline info ───────────────────────────────────────── */}
      <Card padding="md">
        <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider mb-3">
          Timeline
        </p>
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-arc-text-3">Created</span>
            <span className="text-arc-text-2">{formatDate(ticket.created_at)}</span>
          </div>
          {ticket.first_response_at && (
            <div className="flex items-center justify-between">
              <span className="text-arc-text-3">First Response</span>
              <span className="text-arc-text-2">{formatDate(ticket.first_response_at)}</span>
            </div>
          )}
          {ticket.resolved_at && (
            <div className="flex items-center justify-between">
              <span className="text-arc-text-3">Resolved</span>
              <span className="text-arc-text-2">{formatDate(ticket.resolved_at)}</span>
            </div>
          )}
          {ticket.closed_at && (
            <div className="flex items-center justify-between">
              <span className="text-arc-text-3">Closed</span>
              <span className="text-arc-text-2">{formatDate(ticket.closed_at)}</span>
            </div>
          )}
        </div>
      </Card>

      {/* ── Actions ─────────────────────────────────────────────── */}
      {canAct && (
        <div className="flex items-center gap-3">
          <Button variant="primary" onClick={() => setShowResolveConfirm(true)}>
            Mark Resolved
          </Button>
          <Button variant="ghost" onClick={() => setShowCloseConfirm(true)}>
            Close Ticket
          </Button>
        </div>
      )}

      {/* ── Confirm dialogs ─────────────────────────────────────── */}
      <ConfirmDialog
        open={showResolveConfirm}
        onClose={() => setShowResolveConfirm(false)}
        onConfirm={handleResolve}
        title="Mark as Resolved"
        description="Are you sure you want to mark this ticket as resolved? You can reopen it later if needed."
        confirmLabel="Mark Resolved"
      />

      <ConfirmDialog
        open={showCloseConfirm}
        onClose={() => setShowCloseConfirm(false)}
        onConfirm={handleClose}
        title="Close Ticket"
        description="Are you sure you want to close this ticket? This indicates the issue is fully addressed."
        confirmLabel="Close Ticket"
        variant="danger"
      />
    </div>
  );
}
