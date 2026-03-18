'use client';

import { useState, useCallback } from 'react';
import { useApi } from '@arc/shared/hooks/useApi';
import { Button } from '@arc/shared/components/Button';
import { Card } from '@arc/shared/components/Card';
import { StatusBadge } from '@arc/shared/components/StatusBadge';
import { ConfirmDialog } from '@arc/shared/components/Dialog';
import { Skeleton } from '@arc/shared/components/Skeleton';
import { useDeveloper } from '../../hooks/useDeveloper';
import { devApi } from '../../lib/api';
import { KeyCreationDialog } from '../../components/KeyCreationDialog';
import type { ApiKey } from '../../lib/types';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatKeyPrefix(prefix: string): string {
  // Show prefix + masked middle + (key may not have last4, so just show prefix)
  return `${prefix}...`;
}

function timeAgo(timestamp: number | undefined): string {
  if (!timestamp) return 'Never';
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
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
          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
        </svg>
      </div>
      <h3 className="text-lg font-semibold text-arc-text-1 mb-1">
        No API Keys
      </h3>
      <p className="text-sm text-arc-text-3 mb-6 max-w-sm">
        Create your first API key to start making requests to the ARC platform.
      </p>
      <Button variant="primary" onClick={onCreateClick}>
        Create Your First API Key
      </Button>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Key Card
// ---------------------------------------------------------------------------

function KeyCard({
  apiKey,
  onRevoke,
}: {
  apiKey: ApiKey;
  onRevoke: (keyId: string) => void;
}) {
  const [showRevokeConfirm, setShowRevokeConfirm] = useState(false);
  const isRevoked = !apiKey.is_active;

  return (
    <>
      <Card
        padding="md"
        className={isRevoked ? 'opacity-60' : ''}
      >
        <div className="flex items-start justify-between gap-4">
          {/* Left: Key info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <h3 className="text-sm font-semibold text-arc-text-1 truncate">
                {apiKey.key_name}
              </h3>
              {isRevoked ? (
                <StatusBadge status="cancelled" size="sm" />
              ) : apiKey.key_type === 'live' ? (
                <span className="inline-flex items-center px-2 py-0.5 text-[0.6875rem] font-medium rounded-[var(--arc-radius-pill)] bg-arc-success-dim text-arc-success">
                  Live
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 text-[0.6875rem] font-medium rounded-[var(--arc-radius-pill)] bg-arc-info-dim text-arc-info">
                  Test
                </span>
              )}
            </div>

            <code className="text-xs font-mono text-arc-text-3">
              {formatKeyPrefix(apiKey.key_prefix)}
            </code>

            <div className="flex items-center gap-4 mt-3 text-xs text-arc-text-3">
              <span>
                Last used: {timeAgo(apiKey.last_used_at)}
              </span>
              <span>
                Created: {formatDate(apiKey.created_at)}
              </span>
            </div>
          </div>

          {/* Right: Revoke button */}
          {!isRevoked && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => setShowRevokeConfirm(true)}
            >
              Revoke
            </Button>
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={showRevokeConfirm}
        onClose={() => setShowRevokeConfirm(false)}
        onConfirm={() => onRevoke(apiKey.key_id)}
        title="Revoke API Key"
        description={`Are you sure you want to revoke "${apiKey.key_name}"? This cannot be undone. Any applications using this key will immediately lose access.`}
        confirmLabel="Revoke Key"
        variant="danger"
      />
    </>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function KeysPage() {
  const { developer, isLoading: devLoading } = useDeveloper();
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  const {
    data: keys,
    isLoading: keysLoading,
    refetch,
  } = useApi<ApiKey[]>(
    () => (developer ? devApi.listKeys(developer.developer_id) : Promise.resolve([])),
    [developer?.developer_id],
  );

  const isLoading = devLoading || keysLoading;

  const handleRevoke = useCallback(async (keyId: string) => {
    if (!developer) return;
    await devApi.revokeKey(developer.developer_id, keyId);
    refetch();
  }, [developer, refetch]);

  // ── Loading state ────────────────────────────────────────────────────
  if (isLoading || !developer) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton width="120px" height="1.75rem" />
          <Skeleton width="140px" height="2.25rem" variant="rectangular" />
        </div>
        <div className="space-y-3">
          <Skeleton variant="rectangular" height="100px" />
          <Skeleton variant="rectangular" height="100px" />
          <Skeleton variant="rectangular" height="100px" />
        </div>
      </div>
    );
  }

  const activeKeys = keys?.filter((k) => k.is_active) ?? [];
  const revokedKeys = keys?.filter((k) => !k.is_active) ?? [];
  const hasKeys = (keys?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      {/* ── Header ──────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-arc-text-1">API Keys</h1>
        {hasKeys && (
          <Button variant="primary" onClick={() => setShowCreateDialog(true)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Create API Key
          </Button>
        )}
      </div>

      {/* ── Empty state ─────────────────────────────────────────── */}
      {!hasKeys && <EmptyState onCreateClick={() => setShowCreateDialog(true)} />}

      {/* ── Active keys ─────────────────────────────────────────── */}
      {activeKeys.length > 0 && (
        <div className="space-y-3">
          {activeKeys.map((key) => (
            <KeyCard key={key.key_id} apiKey={key} onRevoke={handleRevoke} />
          ))}
        </div>
      )}

      {/* ── Revoked keys ────────────────────────────────────────── */}
      {revokedKeys.length > 0 && (
        <div>
          <p className="text-[0.75rem] font-medium text-arc-text-3 uppercase tracking-wide mb-3">
            Revoked Keys
          </p>
          <div className="space-y-3">
            {revokedKeys.map((key) => (
              <KeyCard key={key.key_id} apiKey={key} onRevoke={handleRevoke} />
            ))}
          </div>
        </div>
      )}

      {/* ── Create dialog ───────────────────────────────────────── */}
      <KeyCreationDialog
        developerId={developer.developer_id}
        open={showCreateDialog}
        onClose={() => setShowCreateDialog(false)}
        onCreated={refetch}
      />
    </div>
  );
}
