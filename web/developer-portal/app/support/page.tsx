'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useApi } from '@arc/shared/hooks/useApi';
import { Button } from '@arc/shared/components/Button';
import { Card } from '@arc/shared/components/Card';
import { StatusBadge } from '@arc/shared/components/StatusBadge';
import { Tabs } from '@arc/shared/components/Tabs';
import { Skeleton } from '@arc/shared/components/Skeleton';
import { useDeveloper } from '../../hooks/useDeveloper';
import { devApi } from '../../lib/api';
import type { SupportTicket, TicketPriority, TicketStatus } from '../../lib/types';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'closed', label: 'Closed' },
];

const CATEGORIES = [
  { value: 'api', label: 'API' },
  { value: 'billing', label: 'Billing' },
  { value: 'technical', label: 'Technical' },
  { value: 'feature_request', label: 'Feature Request' },
  { value: 'bug_report', label: 'Bug Report' },
];

const PRIORITIES: { value: TicketPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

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
  const found = CATEGORIES.find((c) => c.value === cat);
  return found?.label ?? cat;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// ---------------------------------------------------------------------------
// Empty State
// ---------------------------------------------------------------------------

function EmptyState({ onCreateClick }: { onCreateClick: () => void }) {
  return (
    <Card padding="lg" className="flex flex-col items-center justify-center py-16 text-center">
      <div className="rounded-full bg-arc-bg-3 p-4 mb-4">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-arc-text-3">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      </div>
      <h3 className="text-lg font-semibold text-arc-text-1 mb-1">
        No Support Tickets
      </h3>
      <p className="text-sm text-arc-text-3 mb-6 max-w-sm">
        Need help? Open a ticket and our team will get back to you.
      </p>
      <Button variant="primary" onClick={onCreateClick}>
        Open a Ticket
      </Button>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// New Ticket Form
// ---------------------------------------------------------------------------

function NewTicketForm({
  developerId,
  onCreated,
  onCancel,
}: {
  developerId: string;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('api');
  const [priority, setPriority] = useState<TicketPriority>('normal');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!subject.trim()) {
      setError('Subject is required');
      return;
    }
    if (!description.trim()) {
      setError('Description is required');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await devApi.createTicket(developerId, {
        subject: subject.trim(),
        description: description.trim(),
        category,
        priority,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create ticket');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card padding="lg">
      <h3 className="text-base font-semibold text-arc-text-1 mb-4">
        New Support Ticket
      </h3>

      <div className="space-y-4">
        {/* Subject */}
        <div>
          <label htmlFor="ticket-subject" className="block text-sm font-medium text-arc-text-1 mb-1.5">
            Subject
          </label>
          <input
            id="ticket-subject"
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief summary of your issue"
            className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 transition-colors"
            autoFocus
          />
        </div>

        {/* Description */}
        <div>
          <label htmlFor="ticket-description" className="block text-sm font-medium text-arc-text-1 mb-1.5">
            Description
          </label>
          <textarea
            id="ticket-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Provide details about your issue, including steps to reproduce if applicable..."
            rows={5}
            className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 transition-colors resize-y"
          />
        </div>

        {/* Category + Priority row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ticket-category" className="block text-sm font-medium text-arc-text-1 mb-1.5">
              Category
            </label>
            <select
              id="ticket-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 focus:outline-none focus:border-arc-gold-1 transition-colors"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="ticket-priority" className="block text-sm font-medium text-arc-text-1 mb-1.5">
              Priority
            </label>
            <select
              id="ticket-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TicketPriority)}
              className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 focus:outline-none focus:border-arc-gold-1 transition-colors"
            >
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Error */}
        {error && (
          <p className="text-sm text-arc-danger">{error}</p>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="ghost" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} isLoading={isSubmitting}>
            Submit Ticket
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Ticket Card
// ---------------------------------------------------------------------------

function TicketCard({ ticket }: { ticket: SupportTicket }) {
  return (
    <Link href={`/support/${ticket.ticket_id}`}>
      <Card padding="md" hover>
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-arc-text-1 truncate mb-1.5">
              {ticket.subject}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={ticket.status} size="sm" />
              <span className={`inline-flex items-center px-2 py-0.5 text-[0.6875rem] font-medium rounded-[var(--arc-radius-pill)] ${priorityColor(ticket.priority)}`}>
                {ticket.priority}
              </span>
              <span className="inline-flex items-center px-2 py-0.5 text-[0.6875rem] font-medium rounded-[var(--arc-radius-pill)] bg-arc-bg-3 text-arc-text-3 border border-arc-border-1">
                {categoryLabel(ticket.category)}
              </span>
            </div>
          </div>
          <span className="text-xs text-arc-text-3 shrink-0">
            {formatDate(ticket.created_at)}
          </span>
        </div>
      </Card>
    </Link>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function SupportPage() {
  const { developer, isLoading: devLoading } = useDeveloper();
  const [statusFilter, setStatusFilter] = useState('all');
  const [showNewForm, setShowNewForm] = useState(false);

  const {
    data: tickets,
    isLoading: ticketsLoading,
    refetch,
  } = useApi<SupportTicket[]>(
    () => (developer ? devApi.listTickets(developer.developer_id) : Promise.resolve([])),
    [developer?.developer_id],
  );

  const isLoading = devLoading || ticketsLoading;

  // Filter tickets by status (locally)
  const filteredTickets = useMemo(() => {
    if (!tickets) return [];
    if (statusFilter === 'all') return tickets;
    return tickets.filter((t) => t.status === statusFilter);
  }, [tickets, statusFilter]);

  const handleCreated = () => {
    setShowNewForm(false);
    refetch();
  };

  // ── Loading state ────────────────────────────────────────────────────
  if (isLoading || !developer) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton width="100px" height="1.75rem" />
          <Skeleton width="130px" height="2.25rem" variant="rectangular" />
        </div>
        <Skeleton width="100%" height="2.5rem" />
        <div className="space-y-3">
          <Skeleton variant="rectangular" height="80px" />
          <Skeleton variant="rectangular" height="80px" />
          <Skeleton variant="rectangular" height="80px" />
        </div>
      </div>
    );
  }

  const hasTickets = (tickets?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-arc-text-1">Support</h1>
        {hasTickets && !showNewForm && (
          <Button variant="primary" onClick={() => setShowNewForm(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New Ticket
          </Button>
        )}
      </div>

      {/* ── New ticket form ─────────────────────────────────────── */}
      {showNewForm && (
        <NewTicketForm
          developerId={developer.developer_id}
          onCreated={handleCreated}
          onCancel={() => setShowNewForm(false)}
        />
      )}

      {/* ── Empty state ─────────────────────────────────────────── */}
      {!hasTickets && !showNewForm && (
        <EmptyState onCreateClick={() => setShowNewForm(true)} />
      )}

      {/* ── Ticket list ─────────────────────────────────────────── */}
      {hasTickets && (
        <>
          {/* Status filter tabs */}
          <Tabs
            tabs={STATUS_TABS}
            value={statusFilter}
            onChange={setStatusFilter}
            variant="pills"
            size="sm"
          />

          {/* Filtered list */}
          {filteredTickets.length === 0 ? (
            <Card padding="md">
              <p className="text-sm text-arc-text-3 text-center py-4">
                No tickets with status &ldquo;{statusFilter.replace(/_/g, ' ')}&rdquo;
              </p>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredTickets.map((ticket) => (
                <TicketCard key={ticket.ticket_id} ticket={ticket} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
