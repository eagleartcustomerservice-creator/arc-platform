'use client';

import { useState, useCallback } from 'react';
import { useApi } from '@arc/shared/hooks/useApi';
import { Button } from '@arc/shared/components/Button';
import { Card } from '@arc/shared/components/Card';
import { StatusBadge } from '@arc/shared/components/StatusBadge';
import { ConfirmDialog } from '@arc/shared/components/Dialog';
import { Skeleton } from '@arc/shared/components/Skeleton';
import { useDeveloper } from '../../../hooks/useDeveloper';
import { devApi } from '../../../lib/api';
import { WebhookEventPicker } from '../../../components/WebhookEventPicker';
import type { WebhookEndpoint } from '../../../lib/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatTimestamp(ts: number | undefined): string {
  if (!ts) return 'Never';
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ---------------------------------------------------------------------------
// Empty State
// ---------------------------------------------------------------------------

function EmptyState({ onAddClick }: { onAddClick: () => void }) {
  return (
    <Card padding="lg" className="flex flex-col items-center justify-center py-16 text-center">
      <div className="rounded-full bg-arc-bg-3 p-4 mb-4">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-arc-text-3">
          <path d="M18 16.98h-5.99c-1.1 0-1.95.68-2.95 1.76M2 12h4m0 0a4 4 0 1 1 4-4M6 12a4 4 0 1 0 4 4m8-8a4 4 0 1 1-4 4m4-4a4 4 0 1 0-4-4" />
        </svg>
      </div>
      <h3 className="text-lg font-semibold text-arc-text-1 mb-1">
        No Webhooks
      </h3>
      <p className="text-sm text-arc-text-3 mb-6 max-w-sm">
        Set up your first webhook endpoint to receive real-time event notifications from the ARC platform.
      </p>
      <Button variant="primary" onClick={onAddClick}>
        Set Up Your First Webhook
      </Button>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Inline Add Endpoint Form
// ---------------------------------------------------------------------------

function AddEndpointForm({
  developerId,
  onCreated,
  onCancel,
}: {
  developerId: string;
  onCreated: () => void;
  onCancel: () => void;
}) {
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    if (!url.trim()) {
      setError('Webhook URL is required');
      return;
    }
    if (selectedEvents.length === 0) {
      setError('Select at least one event');
      return;
    }

    setIsCreating(true);
    setError(null);

    try {
      await devApi.createWebhook(developerId, {
        url: url.trim(),
        description: description.trim() || undefined,
        events: selectedEvents,
      });
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create webhook');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Card padding="lg">
      <h3 className="text-base font-semibold text-arc-text-1 mb-4">
        Add Webhook Endpoint
      </h3>

      <div className="space-y-4">
        {/* URL */}
        <div>
          <label htmlFor="webhook-url" className="block text-sm font-medium text-arc-text-1 mb-1.5">
            Endpoint URL
          </label>
          <input
            id="webhook-url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://your-app.com/webhooks/arc"
            className="w-full px-3 py-2 text-sm font-mono rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 transition-colors"
            autoFocus
          />
        </div>

        {/* Description */}
        <div>
          <label htmlFor="webhook-desc" className="block text-sm font-medium text-arc-text-1 mb-1.5">
            Description <span className="text-arc-text-3">(optional)</span>
          </label>
          <input
            id="webhook-desc"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Production event listener"
            className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 transition-colors"
          />
        </div>

        {/* Event picker */}
        <div>
          <p className="text-sm font-medium text-arc-text-1 mb-1.5">
            Subscribe to Events
          </p>
          <WebhookEventPicker
            selected={selectedEvents}
            onChange={setSelectedEvents}
          />
        </div>

        {/* Error */}
        {error && (
          <p className="text-sm text-arc-danger">{error}</p>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="ghost" onClick={onCancel} disabled={isCreating}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleCreate} isLoading={isCreating}>
            Create Webhook
          </Button>
        </div>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Webhook Card
// ---------------------------------------------------------------------------

function WebhookCard({
  webhook,
  onDelete,
}: {
  webhook: WebhookEndpoint;
  onDelete: (endpointId: string) => void;
}) {
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  return (
    <>
      <Card padding="md">
        <div className="flex items-start justify-between gap-4">
          {/* Left: Webhook info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <code className="text-sm font-mono text-arc-text-1 truncate">
                {webhook.url}
              </code>
              <StatusBadge
                status={webhook.is_active ? 'active' : 'inactive'}
                size="sm"
              />
            </div>

            {webhook.description && (
              <p className="text-xs text-arc-text-3 mb-2">
                {webhook.description}
              </p>
            )}

            {/* Event pills */}
            <div className="flex flex-wrap gap-1.5 mb-3">
              {webhook.events.map((event) => (
                <span
                  key={event}
                  className="inline-flex items-center px-2 py-0.5 text-[0.625rem] font-mono font-medium rounded-[var(--arc-radius-pill)] bg-arc-bg-3 text-arc-text-3 border border-arc-border-1"
                >
                  {event}
                </span>
              ))}
            </div>

            {/* Meta row */}
            <div className="flex items-center gap-4 text-xs text-arc-text-3">
              {webhook.failure_count > 0 && (
                <span className="inline-flex items-center gap-1 text-arc-warning">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                  {webhook.failure_count} failure{webhook.failure_count !== 1 ? 's' : ''}
                </span>
              )}
              <span>Last success: {formatTimestamp(webhook.last_success_at)}</span>
              {webhook.last_failure_at && (
                <span>Last failure: {formatTimestamp(webhook.last_failure_at)}</span>
              )}
            </div>
          </div>

          {/* Right: Delete button */}
          <Button
            variant="danger"
            size="sm"
            onClick={() => setShowDeleteConfirm(true)}
          >
            Delete
          </Button>
        </div>
      </Card>

      <ConfirmDialog
        open={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={() => onDelete(webhook.endpoint_id)}
        title="Delete Webhook"
        description={`Are you sure you want to delete the webhook for ${webhook.url}? You will stop receiving event notifications at this endpoint.`}
        confirmLabel="Delete Webhook"
        variant="danger"
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function WebhooksManagePage() {
  const { developer, isLoading: devLoading } = useDeveloper();
  const [showAddForm, setShowAddForm] = useState(false);

  const {
    data: webhooks,
    isLoading: webhooksLoading,
    refetch,
  } = useApi<WebhookEndpoint[]>(
    () => (developer ? devApi.listWebhooks(developer.developer_id) : Promise.resolve([])),
    [developer?.developer_id],
  );

  const isLoading = devLoading || webhooksLoading;

  const handleDelete = useCallback(async (endpointId: string) => {
    await devApi.deleteWebhook(endpointId);
    refetch();
  }, [refetch]);

  const handleCreated = () => {
    setShowAddForm(false);
    refetch();
  };

  // ── Loading state ────────────────────────────────────────────────────
  if (isLoading || !developer) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton width="130px" height="1.75rem" />
          <Skeleton width="150px" height="2.25rem" variant="rectangular" />
        </div>
        <div className="space-y-3">
          <Skeleton variant="rectangular" height="120px" />
          <Skeleton variant="rectangular" height="120px" />
        </div>
      </div>
    );
  }

  const hasWebhooks = (webhooks?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-arc-text-1">Webhooks</h1>
        {hasWebhooks && !showAddForm && (
          <Button variant="primary" onClick={() => setShowAddForm(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add Endpoint
          </Button>
        )}
      </div>

      {/* ── Add endpoint form ───────────────────────────────────── */}
      {showAddForm && (
        <AddEndpointForm
          developerId={developer.developer_id}
          onCreated={handleCreated}
          onCancel={() => setShowAddForm(false)}
        />
      )}

      {/* ── Empty state ─────────────────────────────────────────── */}
      {!hasWebhooks && !showAddForm && (
        <EmptyState onAddClick={() => setShowAddForm(true)} />
      )}

      {/* ── Webhook list ────────────────────────────────────────── */}
      {hasWebhooks && (
        <div className="space-y-3">
          {webhooks!.map((webhook) => (
            <WebhookCard
              key={webhook.endpoint_id}
              webhook={webhook}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}
