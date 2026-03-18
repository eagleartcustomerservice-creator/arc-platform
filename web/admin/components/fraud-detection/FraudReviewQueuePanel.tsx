'use client';

import { useEffect, useMemo, useState } from 'react';
import { request } from '../../lib/api-client';

type ReviewStatus = 'pending' | 'in_review' | 'approved' | 'rejected' | 'escalated';
type ReviewPriority = 'low' | 'medium' | 'high' | 'urgent';
type ReviewDecision = 'approve' | 'reject' | 'escalate' | 'request_more_info';
type StatusFilter = ReviewStatus | 'all';
type PriorityFilter = ReviewPriority | 'all';

interface ReviewRow {
  review_id: string;
  master_id: string;
  scan_id: string;
  priority: ReviewPriority;
  status: ReviewStatus;
  assigned_to_person_id: string | null;
  created_at: string;
  master_title: string;
  risk_score: number;
  confidence: number;
  flags_count: number;
}

interface ReviewQueueEnvelope {
  reviews: ReviewRow[];
  total: number;
  limit: number;
  offset: number;
}

interface AssigneeOption {
  person_id: string;
  full_name: string;
  identity_type: string;
  email: string | null;
}

interface ReviewEventRow {
  event_id: string;
  review_id: string;
  master_id: string;
  event_kind: 'created' | 'scan_relinked' | 'assigned' | 'resolved';
  actor_person_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  from_status: string | null;
  to_status: string | null;
  decision: ReviewDecision | null;
  detail: Record<string, unknown> | null;
  created_at: string;
}

type TimelineEventKindFilter = ReviewEventRow['event_kind'] | 'all';

interface TimelineFilters {
  eventKind: TimelineEventKindFilter;
  actorPersonId: string;
  dateFrom: string;
  dateTo: string;
}

interface FraudReviewQueuePanelProps {
  refreshKey?: number;
  onMutation?: () => void;
  onSelectMasterId?: (masterId: string) => void;
}

function statusClass(status: ReviewStatus): string {
  if (status === 'approved') return 'bg-arc-success-dim text-arc-success border-arc-success';
  if (status === 'rejected') return 'bg-arc-danger-dim text-arc-danger border-arc-danger';
  if (status === 'escalated') return 'bg-arc-warning-dim text-arc-warning border-arc-warning';
  if (status === 'in_review') return 'bg-arc-info-dim text-arc-info border-arc-info';
  return 'bg-arc-bg-1 text-arc-text-1 border-arc-border-1';
}

function priorityClass(priority: ReviewPriority): string {
  if (priority === 'urgent') return 'bg-arc-danger-dim text-arc-danger border-arc-danger';
  if (priority === 'high') return 'bg-arc-warning-dim text-arc-warning border-arc-warning';
  if (priority === 'medium') return 'bg-arc-info-dim text-arc-info border-arc-info';
  return 'bg-arc-bg-1 text-arc-text-2 border-arc-border-1';
}

function riskClass(risk: number): string {
  if (risk >= 0.7) return 'text-arc-danger';
  if (risk >= 0.4) return 'text-arc-warning';
  return 'text-arc-success';
}

function eventLabel(kind: ReviewEventRow['event_kind']): string {
  if (kind === 'created') return 'Review Created';
  if (kind === 'scan_relinked') return 'Scan Relinked';
  if (kind === 'assigned') return 'Assigned';
  return 'Resolved';
}

function formatLocalInputAsIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function FraudReviewQueuePanel({ refreshKey = 0, onMutation, onSelectMasterId }: FraudReviewQueuePanelProps) {
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(25);
  const [offset, setOffset] = useState(0);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [notesByReview, setNotesByReview] = useState<Record<string, string>>({});
  const [assigneeQueryByReview, setAssigneeQueryByReview] = useState<Record<string, string>>({});
  const [assigneeOptionsByReview, setAssigneeOptionsByReview] = useState<Record<string, AssigneeOption[]>>({});
  const [selectedAssigneeByReview, setSelectedAssigneeByReview] = useState<Record<string, string>>({});
  const [selectedReviewIds, setSelectedReviewIds] = useState<string[]>([]);
  const [bulkAssigneeId, setBulkAssigneeId] = useState('');
  const [bulkAssigneeOptions, setBulkAssigneeOptions] = useState<AssigneeOption[]>([]);
  const [bulkNotes, setBulkNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [assigneeSearchBusyReview, setAssigneeSearchBusyReview] = useState<string | null>(null);
  const [bulkBusyAction, setBulkBusyAction] = useState<string | null>(null);
  const [bulkAssigneesLoading, setBulkAssigneesLoading] = useState(false);
  const [timelineReviewId, setTimelineReviewId] = useState<string | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<ReviewEventRow[]>([]);
  const [timelineTotal, setTimelineTotal] = useState(0);
  const [timelineLimit, setTimelineLimit] = useState(100);
  const [timelineOffset, setTimelineOffset] = useState(0);
  const [timelineNextOffset, setTimelineNextOffset] = useState<number | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineExporting, setTimelineExporting] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [timelineFilters, setTimelineFilters] = useState<TimelineFilters>({
    eventKind: 'all',
    actorPersonId: '',
    dateFrom: '',
    dateTo: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);

  const hasPrev = offset > 0;
  const hasNext = offset + rows.length < total;
  const hasTimelinePrev = timelineOffset > 0;
  const hasTimelineNext = timelineNextOffset !== null;
  const rangeText = useMemo(() => {
    if (rows.length === 0 || total === 0) return 'No records';
    const start = offset + 1;
    const end = offset + rows.length;
    return `${start}-${end} of ${total}`;
  }, [offset, rows.length, total]);
  const timelineRangeText = useMemo(() => {
    if (timelineTotal === 0 || timelineEvents.length === 0) return 'No events';
    const start = timelineOffset + 1;
    const end = timelineOffset + timelineEvents.length;
    return `${start}-${end} of ${timelineTotal}`;
  }, [timelineEvents.length, timelineOffset, timelineTotal]);

  const openRowIds = useMemo(
    () => rows.filter((row) => row.status === 'pending' || row.status === 'in_review').map((row) => row.review_id),
    [rows],
  );
  const selectedOpenIds = useMemo(
    () => selectedReviewIds.filter((reviewId) => openRowIds.includes(reviewId)),
    [selectedReviewIds, openRowIds],
  );
  const allOpenSelected = openRowIds.length > 0 && selectedOpenIds.length === openRowIds.length;

  async function fetchQueue() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('limit', String(limit));
      params.set('offset', String(offset));
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (priorityFilter !== 'all') params.set('priority', priorityFilter);

      const response = await request<{ ok: boolean; data: ReviewQueueEnvelope }>(
        `/ops/fraud-detection/review-queue?${params.toString()}`,
      );

      if (response.ok) {
        const nextRows = response.data.reviews || [];
        setRows(nextRows);
        setTotal(response.data.total ?? 0);
        const visibleIds = new Set(nextRows.map((row) => row.review_id));
        setSelectedReviewIds((current) => current.filter((reviewId) => visibleIds.has(reviewId)));
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch review queue');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchQueue();
  }, [limit, offset, statusFilter, priorityFilter, refreshKey]);

  useEffect(() => {
    if (selectedOpenIds.length > 0) {
      void ensureBulkAssigneesLoaded();
    }
  }, [selectedOpenIds.length]);

  async function searchAssignees(reviewId: string) {
    const query = (assigneeQueryByReview[reviewId] ?? '').trim();
    setAssigneeSearchBusyReview(reviewId);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set('limit', '10');
      if (query.length > 0) {
        params.set('q', query);
      }

      const response = await request<{ ok: boolean; data: { assignees: AssigneeOption[] } }>(
        `/ops/fraud-detection/assignees?${params.toString()}`,
      );
      if (response.ok) {
        const options = response.data.assignees || [];
        setAssigneeOptionsByReview((current) => ({ ...current, [reviewId]: options }));
        if (options.length === 0) {
          setSelectedAssigneeByReview((current) => ({ ...current, [reviewId]: '' }));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search assignees');
    } finally {
      setAssigneeSearchBusyReview(null);
    }
  }

  async function ensureBulkAssigneesLoaded() {
    if (bulkAssigneesLoading || bulkAssigneeOptions.length > 0) return;
    setBulkAssigneesLoading(true);
    setError(null);

    try {
      const response = await request<{ ok: boolean; data: { assignees: AssigneeOption[] } }>(
        '/ops/fraud-detection/assignees?limit=25',
      );
      if (response.ok) {
        setBulkAssigneeOptions(response.data.assignees || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assignees');
    } finally {
      setBulkAssigneesLoading(false);
    }
  }

  function toggleReviewSelection(reviewId: string) {
    setSelectedReviewIds((current) => {
      if (current.includes(reviewId)) {
        return current.filter((id) => id !== reviewId);
      }
      return [...current, reviewId];
    });
  }

  function toggleSelectAllVisibleOpen() {
    if (allOpenSelected) {
      setSelectedReviewIds((current) => current.filter((reviewId) => !openRowIds.includes(reviewId)));
      return;
    }
    setSelectedReviewIds((current) => {
      const merged = new Set([...current, ...openRowIds]);
      return Array.from(merged);
    });
  }

  async function bulkAssignSelected() {
    if (selectedOpenIds.length === 0) return;
    setBulkBusyAction('assign');
    setLastMessage(null);
    setError(null);

    try {
      const payload: { review_ids: string[]; assigned_to_person_id?: string } = { review_ids: selectedOpenIds };
      if (bulkAssigneeId.trim().length > 0) {
        payload.assigned_to_person_id = bulkAssigneeId.trim();
      }

      const response = await request<{
        ok: boolean;
        data: {
          assigned_count: number;
          skipped_count: number;
          error_count: number;
        };
      }>('/ops/fraud-detection/review-queue/bulk-assign', {
        method: 'POST',
        body: payload,
      });

      if (response.ok) {
        setLastMessage(
          `Bulk assign complete: ${response.data.assigned_count} assigned, ${response.data.skipped_count} skipped, ${response.data.error_count} errors.`,
        );
        onMutation?.();
        setSelectedReviewIds([]);
        await fetchQueue();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed bulk assignment');
    } finally {
      setBulkBusyAction(null);
    }
  }

  async function bulkResolveSelected(decision: ReviewDecision) {
    if (selectedOpenIds.length === 0) return;
    setBulkBusyAction(decision);
    setLastMessage(null);
    setError(null);

    try {
      const response = await request<{
        ok: boolean;
        data: {
          resolved_count: number;
          skipped_count: number;
          error_count: number;
        };
      }>('/ops/fraud-detection/review-queue/bulk-resolve', {
        method: 'POST',
        body: {
          review_ids: selectedOpenIds,
          decision,
          notes: bulkNotes.trim().length > 0 ? bulkNotes.trim() : undefined,
        },
      });

      if (response.ok) {
        setLastMessage(
          `Bulk ${decision.replaceAll('_', ' ')} complete: ${response.data.resolved_count} resolved, ${response.data.skipped_count} skipped, ${response.data.error_count} errors.`,
        );
        setBulkNotes('');
        onMutation?.();
        setSelectedReviewIds([]);
        await fetchQueue();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed bulk ${decision.replaceAll('_', ' ')}`);
    } finally {
      setBulkBusyAction(null);
    }
  }

  function buildTimelineFilterParams(filters: TimelineFilters): URLSearchParams | null {
    const params = new URLSearchParams();
    if (filters.eventKind !== 'all') params.set('event_kind', filters.eventKind);
    if (filters.actorPersonId.trim().length > 0) params.set('actor_person_id', filters.actorPersonId.trim());

    if (filters.dateFrom.trim().length > 0) {
      const isoFrom = formatLocalInputAsIso(filters.dateFrom);
      if (!isoFrom) {
        setTimelineError('Invalid "From" date');
        return null;
      }
      params.set('date_from', isoFrom);
    }
    if (filters.dateTo.trim().length > 0) {
      const isoTo = formatLocalInputAsIso(filters.dateTo);
      if (!isoTo) {
        setTimelineError('Invalid "To" date');
        return null;
      }
      params.set('date_to', isoTo);
    }

    return params;
  }

  function buildTimelineParams(
    filters: TimelineFilters,
    pageLimit: number,
    pageOffset: number,
  ): URLSearchParams | null {
    const params = buildTimelineFilterParams(filters);
    if (!params) return null;
    params.set('limit', String(pageLimit));
    params.set('offset', String(pageOffset));
    return params;
  }

  async function fetchTimeline(reviewId: string, filters: TimelineFilters, pageOffset = 0, pageLimit = timelineLimit) {
    setTimelineLoading(true);
    setTimelineError(null);
    setTimelineEvents([]);

    const params = buildTimelineParams(filters, pageLimit, pageOffset);
    if (!params) {
      setTimelineLoading(false);
      return;
    }

    try {
      const response = await request<{
        ok: boolean;
        data: {
          review_id: string;
          total?: number;
          limit?: number;
          offset?: number;
          has_next?: boolean;
          next_offset?: number | null;
          events: ReviewEventRow[];
        };
      }>(`/ops/fraud-detection/review-queue/${encodeURIComponent(reviewId)}/events?${params.toString()}`);
      if (response.ok) {
        const events = response.data.events || [];
        const nextLimit = Number(response.data.limit ?? pageLimit);
        const nextOffset = Number(response.data.offset ?? pageOffset);
        const totalEvents = Number(response.data.total ?? events.length);
        const hasNextPage = Boolean(response.data.has_next ?? (nextOffset + events.length < totalEvents));
        const nextOffsetValue = hasNextPage
          ? Number(response.data.next_offset ?? (nextOffset + events.length))
          : null;

        setTimelineEvents(events);
        setTimelineTotal(totalEvents);
        setTimelineLimit(nextLimit);
        setTimelineOffset(nextOffset);
        setTimelineNextOffset(nextOffsetValue);
      }
    } catch (err) {
      setTimelineError(err instanceof Error ? err.message : 'Failed to load review timeline');
    } finally {
      setTimelineLoading(false);
    }
  }

  async function openTimeline(reviewId: string) {
    const defaults: TimelineFilters = {
      eventKind: 'all',
      actorPersonId: '',
      dateFrom: '',
      dateTo: '',
    };
    setTimelineFilters(defaults);
    setTimelineLimit(100);
    setTimelineOffset(0);
    setTimelineNextOffset(null);
    setTimelineReviewId(reviewId);
    await fetchTimeline(reviewId, defaults, 0, 100);
  }

  async function applyTimelineFilters() {
    if (!timelineReviewId) return;
    setTimelineOffset(0);
    setTimelineNextOffset(null);
    await fetchTimeline(timelineReviewId, timelineFilters, 0, timelineLimit);
  }

  async function clearTimelineFilters() {
    if (!timelineReviewId) return;
    const defaults: TimelineFilters = {
      eventKind: 'all',
      actorPersonId: '',
      dateFrom: '',
      dateTo: '',
    };
    setTimelineFilters(defaults);
    setTimelineOffset(0);
    setTimelineNextOffset(null);
    await fetchTimeline(timelineReviewId, defaults, 0, timelineLimit);
  }

  async function exportTimelineCsv() {
    if (!timelineReviewId) return;
    setTimelineExporting(true);
    setTimelineError(null);

    try {
      const params = buildTimelineFilterParams(timelineFilters);
      if (!params) {
        setTimelineExporting(false);
        return;
      }
      params.set('max_rows', '50000');

      const base = process.env.NEXT_PUBLIC_API_URL ?? '';
      const endpoint = `${base}/ops/fraud-detection/review-queue/${encodeURIComponent(timelineReviewId)}/events/export.csv?${params.toString()}`;
      const response = await fetch(endpoint, { method: 'GET', credentials: 'include' });
      if (!response.ok) {
        throw new Error(`Export failed (${response.status})`);
      }
      const matchedRows = Number(response.headers.get('x-export-matched-rows') || '0');
      const returnedRows = Number(response.headers.get('x-export-returned-rows') || '0');
      const truncated = response.headers.get('x-export-truncated') === '1';
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fraud-review-${timelineReviewId}-timeline.csv`;
      a.click();
      URL.revokeObjectURL(url);
      if (truncated) {
        setLastMessage(`Downloaded ${returnedRows} of ${matchedRows} events (server export cap applied).`);
      } else if (returnedRows > 0) {
        setLastMessage(`Downloaded ${returnedRows} timeline events.`);
      } else {
        setLastMessage('Timeline CSV export downloaded.');
      }
    } catch (err) {
      setTimelineError(err instanceof Error ? err.message : 'Failed to export timeline');
    } finally {
      setTimelineExporting(false);
    }
  }

  async function goToPreviousTimelinePage() {
    if (!timelineReviewId || !hasTimelinePrev || timelineLoading) return;
    const prevOffset = Math.max(0, timelineOffset - timelineLimit);
    await fetchTimeline(timelineReviewId, timelineFilters, prevOffset, timelineLimit);
  }

  async function goToNextTimelinePage() {
    if (!timelineReviewId || !hasTimelineNext || timelineLoading || timelineNextOffset === null) return;
    await fetchTimeline(timelineReviewId, timelineFilters, timelineNextOffset, timelineLimit);
  }

  async function changeTimelineLimit(nextLimit: number) {
    if (!timelineReviewId) {
      setTimelineLimit(nextLimit);
      return;
    }
    setTimelineLimit(nextLimit);
    setTimelineOffset(0);
    setTimelineNextOffset(null);
    await fetchTimeline(timelineReviewId, timelineFilters, 0, nextLimit);
  }

  async function assignReview(reviewId: string) {
    setBusyKey(`${reviewId}:assign`);
    setLastMessage(null);
    setError(null);

    try {
      const assignedTo = selectedAssigneeByReview[reviewId]?.trim();
      const body = assignedTo ? { assigned_to_person_id: assignedTo } : {};
      await request(`/ops/fraud-detection/review-queue/${encodeURIComponent(reviewId)}/assign`, {
        method: 'POST',
        body,
      });
      setLastMessage(`Assigned review ${reviewId}`);
      onMutation?.();
      await fetchQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to assign review ${reviewId}`);
    } finally {
      setBusyKey(null);
    }
  }

  async function resolveReview(reviewId: string, decision: ReviewDecision) {
    setBusyKey(`${reviewId}:${decision}`);
    setLastMessage(null);
    setError(null);

    try {
      const notes = notesByReview[reviewId]?.trim();
      await request(`/ops/fraud-detection/review-queue/${encodeURIComponent(reviewId)}/resolve`, {
        method: 'POST',
        body: {
          decision,
          notes: notes ? notes : undefined,
        },
      });

      setLastMessage(`Resolved ${reviewId} with ${decision.replaceAll('_', ' ')}`);
      onMutation?.();
      await fetchQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to resolve review ${reviewId}`);
    } finally {
      setBusyKey(null);
    }
  }

  const isOpenStatus = (status: ReviewStatus) => status === 'pending' || status === 'in_review';

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Review Queue</h2>
          <p className="text-sm text-arc-text-2 mt-1">Assign and resolve flagged scans with an auditable decision trail.</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as StatusFilter);
              setOffset(0);
            }}
            className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 px-3 py-2 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="in_review">In Review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="escalated">Escalated</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(event) => {
              setPriorityFilter(event.target.value as PriorityFilter);
              setOffset(0);
            }}
            className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 px-3 py-2 text-sm"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select
            value={String(limit)}
            onChange={(event) => {
              setLimit(Number(event.target.value));
              setOffset(0);
            }}
            className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 px-3 py-2 text-sm"
          >
            <option value="25">25 rows</option>
            <option value="50">50 rows</option>
            <option value="100">100 rows</option>
          </select>
          <button
            type="button"
            onClick={() => {
              void fetchQueue();
            }}
            className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 px-3 py-2 text-sm font-semibold"
          >
            Refresh
          </button>
        </div>
      </div>

      {selectedOpenIds.length > 0 && (
        <div className="px-6 pt-4">
          <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-4 space-y-3">
            <div className="text-sm font-semibold text-arc-text-1">
              Bulk actions on {selectedOpenIds.length} selected open review{selectedOpenIds.length === 1 ? '' : 's'}
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <select
                  value={bulkAssigneeId}
                  onChange={(event) => setBulkAssigneeId(event.target.value)}
                  className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 px-3 py-2 text-sm"
                >
                  <option value="">Assign selected to me</option>
                  {bulkAssigneeOptions.map((option) => (
                    <option key={option.person_id} value={option.person_id}>
                      {option.full_name} ({option.person_id})
                    </option>
                  ))}
                </select>
                <input
                  value={bulkNotes}
                  onChange={(event) => setBulkNotes(event.target.value)}
                  placeholder="Optional notes for bulk resolve"
                  className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-1 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={bulkBusyAction !== null || busyKey !== null}
                  onClick={() => {
                    void bulkAssignSelected();
                  }}
                  className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                >
                  {bulkBusyAction === 'assign' ? 'Assigning...' : 'Bulk Assign'}
                </button>
                <button
                  type="button"
                  disabled={bulkBusyAction !== null || busyKey !== null}
                  onClick={() => {
                    void bulkResolveSelected('approve');
                  }}
                  className="rounded-[var(--arc-radius-button)] bg-arc-success px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {bulkBusyAction === 'approve' ? 'Approving...' : 'Bulk Approve'}
                </button>
                <button
                  type="button"
                  disabled={bulkBusyAction !== null || busyKey !== null}
                  onClick={() => {
                    void bulkResolveSelected('reject');
                  }}
                  className="rounded-[var(--arc-radius-button)] bg-arc-danger px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {bulkBusyAction === 'reject' ? 'Rejecting...' : 'Bulk Reject'}
                </button>
                <button
                  type="button"
                  disabled={bulkBusyAction !== null || busyKey !== null}
                  onClick={() => {
                    void bulkResolveSelected('escalate');
                  }}
                  className="rounded-[var(--arc-radius-button)] bg-arc-warning px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {bulkBusyAction === 'escalate' ? 'Escalating...' : 'Bulk Escalate'}
                </button>
                <button
                  type="button"
                  disabled={bulkBusyAction !== null || busyKey !== null}
                  onClick={() => {
                    void bulkResolveSelected('request_more_info');
                  }}
                  className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                >
                  {bulkBusyAction === 'request_more_info' ? 'Updating...' : 'Bulk Need Info'}
                </button>
              </div>
            </div>
            {bulkAssigneesLoading && <div className="text-xs text-arc-text-3">Loading assignees...</div>}
          </div>
        </div>
      )}

      {(error || lastMessage) && (
        <div className="px-6 pt-4">
          {error && (
            <div className="mb-3 rounded-[var(--arc-radius-button)] border border-arc-danger bg-arc-danger-dim p-3 text-sm text-arc-danger">
              {error}
            </div>
          )}
          {lastMessage && (
            <div className="mb-3 rounded-[var(--arc-radius-button)] border border-arc-success bg-arc-success-dim p-3 text-sm text-arc-success">
              {lastMessage}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="p-6 text-sm text-arc-text-3">Loading review queue...</div>
      ) : rows.length === 0 ? (
        <div className="p-10 text-center text-arc-text-3">No reviews match the current filter.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1260px]">
            <thead className="bg-arc-bg-1 border-y border-arc-border-1">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-arc-text-3 uppercase w-10">
                  <input
                    type="checkbox"
                    checked={allOpenSelected}
                    onChange={toggleSelectAllVisibleOpen}
                    disabled={openRowIds.length === 0}
                    aria-label="Select all open reviews"
                    className="h-4 w-4 rounded border-arc-border-1 bg-arc-bg-2 text-arc-info"
                  />
                </th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-arc-text-3 uppercase">Artwork</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-arc-text-3 uppercase">Risk</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-arc-text-3 uppercase">Priority</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-arc-text-3 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-arc-text-3 uppercase">Assignment</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-arc-text-3 uppercase">Decision Notes</th>
                <th className="px-4 py-3 text-left text-xs font-semibold text-arc-text-3 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {rows.map((row) => {
                const open = isOpenStatus(row.status);
                const note = notesByReview[row.review_id] ?? '';
                const assigneeQuery = assigneeQueryByReview[row.review_id] ?? '';
                const assigneeOptions = assigneeOptionsByReview[row.review_id] ?? [];
                const selectedAssignee = selectedAssigneeByReview[row.review_id] ?? '';
                const selected = selectedReviewIds.includes(row.review_id);

                return (
                  <tr key={row.review_id} className="hover:bg-arc-bg-1/60">
                    <td className="px-4 py-4 align-top">
                      {open ? (
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleReviewSelection(row.review_id)}
                          aria-label={`Select review ${row.review_id}`}
                          className="mt-1 h-4 w-4 rounded border-arc-border-1 bg-arc-bg-2 text-arc-info"
                        />
                      ) : (
                        <span className="text-xs text-arc-text-3">—</span>
                      )}
                    </td>
                    <td className="px-4 py-4 align-top">
                      <button
                        type="button"
                        onClick={() => onSelectMasterId?.(row.master_id)}
                        className="text-left"
                      >
                        <div className="text-sm font-semibold text-arc-text-1 hover:text-arc-info">{row.master_title}</div>
                        <div className="text-xs font-mono text-arc-text-3">{row.master_id}</div>
                        <div className="text-xs text-arc-text-3 mt-1">Review {row.review_id}</div>
                      </button>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <div className={`text-sm font-semibold ${riskClass(row.risk_score)}`}>
                        {(row.risk_score * 100).toFixed(1)}%
                      </div>
                      <div className="text-xs text-arc-text-3">Confidence {(row.confidence * 100).toFixed(1)}%</div>
                      <div className="text-xs text-arc-text-3">Flags {row.flags_count}</div>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded border ${priorityClass(row.priority)}`}>
                        {row.priority}
                      </span>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded border ${statusClass(row.status)}`}>
                        {row.status.replace('_', ' ')}
                      </span>
                      <div className="text-xs text-arc-text-3 mt-1">{new Date(row.created_at).toLocaleString()}</div>
                    </td>
                    <td className="px-4 py-4 align-top">
                      <div className="text-xs text-arc-text-3 mb-1">{row.assigned_to_person_id || 'Unassigned'}</div>
                      {open && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-[1fr_auto] gap-2">
                            <input
                              value={assigneeQuery}
                              onChange={(event) => {
                                setAssigneeQueryByReview((current) => ({ ...current, [row.review_id]: event.target.value }));
                              }}
                              placeholder="Search assignee"
                              className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-2 py-1 text-xs text-arc-text-1"
                            />
                            <button
                              type="button"
                              disabled={busyKey !== null || assigneeSearchBusyReview !== null}
                              onClick={() => {
                                void searchAssignees(row.review_id);
                              }}
                              className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-2 py-1 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                            >
                              {assigneeSearchBusyReview === row.review_id ? 'Searching...' : 'Find'}
                            </button>
                          </div>

                          <select
                            value={selectedAssignee}
                            onChange={(event) => {
                              setSelectedAssigneeByReview((current) => ({ ...current, [row.review_id]: event.target.value }));
                            }}
                            className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-2 py-1 text-xs text-arc-text-1"
                          >
                            <option value="">Assign to me</option>
                            {assigneeOptions.map((option) => (
                              <option key={option.person_id} value={option.person_id}>
                                {option.full_name} ({option.person_id})
                              </option>
                            ))}
                          </select>
                          {selectedAssignee && (
                            <div className="text-xs text-arc-text-3">
                              Selected: {selectedAssignee}
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => {
                              void assignReview(row.review_id);
                            }}
                            className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-2 py-1 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                          >
                            {busyKey === `${row.review_id}:assign` ? 'Assigning...' : 'Assign'}
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4 align-top">
                      {open ? (
                        <textarea
                          value={note}
                          onChange={(event) => {
                            setNotesByReview((current) => ({ ...current, [row.review_id]: event.target.value }));
                          }}
                          rows={3}
                          placeholder="Optional notes"
                          className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-2 text-xs text-arc-text-1"
                        />
                      ) : (
                        <span className="text-xs text-arc-text-3">Resolved review</span>
                      )}
                    </td>
                    <td className="px-4 py-4 align-top">
                      {open ? (
                        <div className="space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                void resolveReview(row.review_id, 'approve');
                              }}
                              className="rounded-[var(--arc-radius-button)] bg-arc-success px-2 py-1 text-xs font-semibold text-white disabled:opacity-60"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                void resolveReview(row.review_id, 'reject');
                              }}
                              className="rounded-[var(--arc-radius-button)] bg-arc-danger px-2 py-1 text-xs font-semibold text-white disabled:opacity-60"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                void resolveReview(row.review_id, 'escalate');
                              }}
                              className="rounded-[var(--arc-radius-button)] bg-arc-warning px-2 py-1 text-xs font-semibold text-white disabled:opacity-60"
                            >
                              Escalate
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => {
                                void resolveReview(row.review_id, 'request_more_info');
                              }}
                              className="rounded-[var(--arc-radius-button)] bg-arc-bg-1 border border-arc-border-1 px-2 py-1 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                            >
                              Need Info
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              void openTimeline(row.review_id);
                            }}
                            className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-2 py-1 text-xs font-semibold text-arc-text-1"
                          >
                            View Timeline
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <span className="text-xs text-arc-text-3">No actions</span>
                          <button
                            type="button"
                            onClick={() => {
                              void openTimeline(row.review_id);
                            }}
                            className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-2 py-1 text-xs font-semibold text-arc-text-1"
                          >
                            View Timeline
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-6 py-4 border-t border-arc-border-1 flex items-center justify-between">
        <div className="text-xs text-arc-text-3">{rangeText}</div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!hasPrev || loading}
            onClick={() => setOffset((current) => Math.max(0, current - limit))}
            className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-3 py-1 text-sm font-semibold text-arc-text-1 disabled:opacity-60"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={!hasNext || loading}
            onClick={() => setOffset((current) => current + limit)}
            className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 px-3 py-1 text-sm font-semibold text-arc-text-1 disabled:opacity-60"
          >
            Next
          </button>
        </div>
      </div>

      {timelineReviewId && (
        <div className="fixed inset-0 z-50 bg-black/70 p-4 md:p-10">
          <div className="mx-auto h-full max-w-4xl overflow-y-auto">
            <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2">
              <div className="flex items-center justify-between border-b border-arc-border-1 px-6 py-4">
                <div>
                  <h3 className="text-lg font-semibold text-arc-text-1">Review Timeline</h3>
                  <div className="text-xs font-mono text-arc-text-3">{timelineReviewId}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTimelineReviewId(null);
                    setTimelineEvents([]);
                    setTimelineTotal(0);
                    setTimelineOffset(0);
                    setTimelineNextOffset(null);
                    setTimelineError(null);
                  }}
                  className="rounded-[var(--arc-radius-button)] border border-arc-border-1 px-3 py-2 text-sm text-arc-text-1"
                >
                  Close
                </button>
              </div>
              <div className="border-b border-arc-border-1 bg-arc-bg-1 px-6 py-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                  <select
                    value={timelineFilters.eventKind}
                    onChange={(event) =>
                      setTimelineFilters((current) => ({ ...current, eventKind: event.target.value as TimelineEventKindFilter }))
                    }
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-sm text-arc-text-1"
                  >
                    <option value="all">All Events</option>
                    <option value="created">Created</option>
                    <option value="scan_relinked">Scan Relinked</option>
                    <option value="assigned">Assigned</option>
                    <option value="resolved">Resolved</option>
                  </select>
                  <input
                    value={timelineFilters.actorPersonId}
                    onChange={(event) =>
                      setTimelineFilters((current) => ({ ...current, actorPersonId: event.target.value }))
                    }
                    placeholder="Actor person_id"
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-sm text-arc-text-1"
                  />
                  <input
                    type="datetime-local"
                    value={timelineFilters.dateFrom}
                    onChange={(event) => setTimelineFilters((current) => ({ ...current, dateFrom: event.target.value }))}
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-sm text-arc-text-1"
                  />
                  <input
                    type="datetime-local"
                    value={timelineFilters.dateTo}
                    onChange={(event) => setTimelineFilters((current) => ({ ...current, dateTo: event.target.value }))}
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-sm text-arc-text-1"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={timelineLoading || timelineExporting}
                    onClick={() => {
                      void applyTimelineFilters();
                    }}
                    className="rounded-[var(--arc-radius-button)] bg-arc-info px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    Apply Filters
                  </button>
                  <button
                    type="button"
                    disabled={timelineLoading || timelineExporting}
                    onClick={() => {
                      void clearTimelineFilters();
                    }}
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                  >
                    Clear
                  </button>
                  <select
                    value={String(timelineLimit)}
                    disabled={timelineLoading || timelineExporting}
                    onChange={(event) => {
                      void changeTimelineLimit(Number(event.target.value));
                    }}
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-xs text-arc-text-1 disabled:opacity-60"
                  >
                    <option value="50">50 rows</option>
                    <option value="100">100 rows</option>
                    <option value="250">250 rows</option>
                    <option value="500">500 rows</option>
                  </select>
                  <button
                    type="button"
                    disabled={timelineTotal === 0 || timelineLoading || timelineExporting}
                    onClick={() => {
                      void exportTimelineCsv();
                    }}
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                  >
                    {timelineExporting ? 'Exporting...' : 'Export CSV'}
                  </button>
                  <button
                    type="button"
                    disabled={!hasTimelinePrev || timelineLoading || timelineExporting}
                    onClick={() => {
                      void goToPreviousTimelinePage();
                    }}
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={!hasTimelineNext || timelineLoading || timelineExporting}
                    onClick={() => {
                      void goToNextTimelinePage();
                    }}
                    className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 px-3 py-2 text-xs font-semibold text-arc-text-1 disabled:opacity-60"
                  >
                    Next
                  </button>
                  <div className="text-xs text-arc-text-3">{timelineRangeText}</div>
                </div>
              </div>
              <div className="space-y-3 p-6">
                {timelineLoading ? (
                  <div className="text-sm text-arc-text-3">Loading timeline...</div>
                ) : timelineError ? (
                  <div className="rounded-[var(--arc-radius-button)] border border-arc-danger bg-arc-danger-dim p-3 text-sm text-arc-danger">
                    {timelineError}
                  </div>
                ) : timelineEvents.length === 0 ? (
                  <div className="text-sm text-arc-text-3">No audit events recorded for this review.</div>
                ) : (
                  timelineEvents.map((event) => (
                    <div
                      key={event.event_id}
                      className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-arc-text-1">{eventLabel(event.event_kind)}</div>
                        <div className="text-xs text-arc-text-3">{new Date(event.created_at).toLocaleString()}</div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-3 text-xs text-arc-text-2">
                        <span>
                          Actor:{' '}
                          <span className="text-arc-text-1">
                            {event.actor_name || event.actor_person_id || 'system'}
                          </span>
                        </span>
                        {event.from_status && event.to_status && (
                          <span>
                            Status:{' '}
                            <span className="text-arc-text-1">
                              {event.from_status} → {event.to_status}
                            </span>
                          </span>
                        )}
                        {event.decision && (
                          <span>
                            Decision:{' '}
                            <span className="text-arc-text-1">{event.decision.replaceAll('_', ' ')}</span>
                          </span>
                        )}
                      </div>
                      {event.detail && (
                        <pre className="mt-3 overflow-x-auto rounded bg-arc-bg-2 p-2 text-xs text-arc-text-3">
                          {JSON.stringify(event.detail, null, 2)}
                        </pre>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
