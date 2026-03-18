'use client';

import { useState } from 'react';
import { Button } from '@arc/shared/components/Button';
import { Dialog } from '@arc/shared/components/Dialog';
import { devApi } from '../lib/api';
import type { ApiKeyWithSecret, KeyType } from '../lib/types';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface KeyCreationDialogProps {
  developerId: string;
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function KeyCreationDialog({ developerId, open, onClose, onCreated }: KeyCreationDialogProps) {
  const [keyName, setKeyName] = useState('');
  const [keyType, setKeyType] = useState<KeyType>('test');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdKey, setCreatedKey] = useState<ApiKeyWithSecret | null>(null);
  const [copied, setCopied] = useState(false);

  // ── Reset state when dialog opens ───────────────────────────────────
  const handleClose = () => {
    if (createdKey) {
      // Key was created — trigger refresh
      onCreated();
    }
    setKeyName('');
    setKeyType('test');
    setIsCreating(false);
    setError(null);
    setCreatedKey(null);
    setCopied(false);
    onClose();
  };

  // ── Create key ──────────────────────────────────────────────────────
  const handleCreate = async () => {
    if (!keyName.trim()) {
      setError('Key name is required');
      return;
    }

    setIsCreating(true);
    setError(null);

    try {
      const result = await devApi.createKey(developerId, {
        key_name: keyName.trim(),
        key_type: keyType,
      });
      setCreatedKey(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create key');
    } finally {
      setIsCreating(false);
    }
  };

  // ── Copy key to clipboard ──────────────────────────────────────────
  const handleCopy = async () => {
    if (!createdKey) return;
    try {
      await navigator.clipboard.writeText(createdKey.api_key);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may not be available
    }
  };

  // ── Success view (key created) ─────────────────────────────────────
  if (createdKey) {
    return (
      <Dialog open={open} onClose={handleClose} title="API Key Created" size="md">
        <div className="space-y-4">
          {/* Key display */}
          <div className="rounded-[var(--arc-radius-card)] border border-arc-gold-border bg-arc-black p-4">
            <p className="text-[0.6875rem] font-medium uppercase tracking-widest text-arc-text-3 mb-2">
              Your API Key
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 font-mono text-sm text-arc-gold-1 break-all select-all">
                {createdKey.api_key}
              </code>
              <button
                onClick={handleCopy}
                className="shrink-0 p-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
                aria-label="Copy API key"
              >
                {copied ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/* Warning */}
          <div className="rounded-[var(--arc-radius-card)] border border-arc-warning/30 bg-[rgba(236,173,62,0.08)] p-3 flex items-start gap-2.5">
            <svg className="shrink-0 mt-0.5 text-arc-warning" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <p className="text-sm text-arc-warning">
              Save this key now. It will not be shown again.
            </p>
          </div>

          {/* Done button */}
          <div className="flex justify-end pt-2">
            <Button variant="primary" onClick={handleClose}>
              Done
            </Button>
          </div>
        </div>
      </Dialog>
    );
  }

  // ── Creation form ──────────────────────────────────────────────────
  return (
    <Dialog open={open} onClose={handleClose} title="Create API Key" description="Generate a new API key for your integration." size="md">
      <div className="space-y-5">
        {/* Key name */}
        <div>
          <label htmlFor="key-name" className="block text-sm font-medium text-arc-text-1 mb-1.5">
            Key Name
          </label>
          <input
            id="key-name"
            type="text"
            value={keyName}
            onChange={(e) => setKeyName(e.target.value)}
            placeholder="e.g. Production Server"
            className="w-full px-3 py-2 text-sm rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 transition-colors"
            autoFocus
          />
        </div>

        {/* Key type toggle */}
        <div>
          <label className="block text-sm font-medium text-arc-text-1 mb-1.5">
            Key Type
          </label>
          <div className="inline-flex gap-1 p-1 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)]">
            <button
              type="button"
              onClick={() => setKeyType('test')}
              className={[
                'px-4 py-1.5 text-sm font-medium rounded-[var(--arc-radius-small)] transition-all',
                keyType === 'test'
                  ? 'bg-arc-info-dim text-arc-info shadow-sm'
                  : 'text-arc-text-3 hover:text-arc-text-1',
              ].join(' ')}
            >
              Test
            </button>
            <button
              type="button"
              onClick={() => setKeyType('live')}
              className={[
                'px-4 py-1.5 text-sm font-medium rounded-[var(--arc-radius-small)] transition-all',
                keyType === 'live'
                  ? 'bg-arc-success-dim text-arc-success shadow-sm'
                  : 'text-arc-text-3 hover:text-arc-text-1',
              ].join(' ')}
            >
              Live
            </button>
          </div>
          <p className="mt-1.5 text-xs text-arc-text-3">
            {keyType === 'test'
              ? 'Test keys work in sandbox mode. No real data is affected.'
              : 'Live keys access production data. Use with caution.'}
          </p>
        </div>

        {/* Error */}
        {error && (
          <p className="text-sm text-arc-danger">{error}</p>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="ghost" onClick={handleClose} disabled={isCreating}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleCreate} isLoading={isCreating}>
            Create Key
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export default KeyCreationDialog;
