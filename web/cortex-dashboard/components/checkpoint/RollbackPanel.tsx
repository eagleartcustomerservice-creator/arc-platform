'use client';

import { useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { CheckpointSummary, RollbackResponse } from '../../../shared/lib/ptt';

// ─── RollbackPanel ─────────────────────────────────────────────────────────────

interface RollbackPanelProps {
  sessionId: string;
  /** Checkpoint to preview before rolling back. If null, rolls back to most recent. */
  previewCheckpoint?: CheckpointSummary | null;
  onRollbackComplete?: (response: RollbackResponse) => void;
}

export function RollbackPanel({
  sessionId,
  previewCheckpoint,
  onRollbackComplete,
}: RollbackPanelProps) {
  const [phase, setPhase] = useState<'idle' | 'confirming' | 'rolling' | 'done' | 'error'>('idle');
  const [result, setResult] = useState<RollbackResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRollback = async () => {
    setPhase('rolling');
    setErrorMsg(null);
    try {
      const body: Record<string, string> = { sessionId };
      if (previewCheckpoint) body.checkpointId = previewCheckpoint.id;

      const res = await request<RollbackResponse>('/api/runtime/rollback', {
        method: 'POST',
        body,
        unwrapData: false,
      });

      setResult(res);
      setPhase('done');
      onRollbackComplete?.(res);
    } catch (err) {
      setErrorMsg((err as Error).message ?? 'Rollback failed');
      setPhase('error');
    }
  };

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5 space-y-4">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3">
        Rollback &amp; Restore
      </h2>

      {/* Preview */}
      {previewCheckpoint && (
        <div className="rounded bg-arc-bg-3 border border-arc-border-2 p-3 text-xs space-y-1">
          <p className="text-arc-text-3 uppercase tracking-wider text-[10px] font-semibold mb-1">
            Restore Point
          </p>
          <p>
            <span className="text-arc-text-3">ID: </span>
            <span className="font-mono text-arc-text-2">{previewCheckpoint.id.slice(0, 16)}…</span>
          </p>
          <p>
            <span className="text-arc-text-3">Time: </span>
            <span className="text-arc-text-2">{new Date(previewCheckpoint.timestamp).toLocaleString()}</span>
          </p>
          <p>
            <span className="text-arc-text-3">Mode: </span>
            <span className="font-mono text-arc-text-2">{previewCheckpoint.modeId}</span>
          </p>
          <p>
            <span className="text-arc-text-3">Grade: </span>
            <span className="text-arc-text-2">{previewCheckpoint.immutability}</span>
          </p>
          <p>
            <span className="text-arc-text-3">Reason: </span>
            <span className="text-arc-text-2">{previewCheckpoint.reason}</span>
          </p>
        </div>
      )}

      {!previewCheckpoint && phase === 'idle' && (
        <p className="text-xs text-arc-text-3">
          No checkpoint selected. Rolling back will restore to the most recent checkpoint for this session.
        </p>
      )}

      {/* Actions */}
      {phase === 'idle' && (
        <button
          onClick={() => setPhase('confirming')}
          className="px-4 py-2 rounded-[var(--arc-radius-button)] text-xs font-semibold bg-arc-warning/10 text-arc-warning border border-arc-warning/30 hover:bg-arc-warning/20 transition-colors"
        >
          Initiate Rollback…
        </button>
      )}

      {phase === 'confirming' && (
        <div className="flex items-center gap-3">
          <p className="text-xs text-arc-warning font-semibold">
            ⚠ This will restore session state. Confirm?
          </p>
          <button
            onClick={handleRollback}
            className="px-3 py-1.5 rounded text-xs font-semibold bg-arc-danger/10 text-arc-danger border border-arc-danger/30 hover:bg-arc-danger/20"
          >
            Confirm Rollback
          </button>
          <button
            onClick={() => setPhase('idle')}
            className="px-3 py-1.5 rounded text-xs text-arc-text-3 hover:text-arc-text-1"
          >
            Cancel
          </button>
        </div>
      )}

      {phase === 'rolling' && (
        <p className="text-xs text-arc-text-3 animate-pulse">Rolling back…</p>
      )}

      {phase === 'done' && result && (
        <div className="rounded bg-arc-success/5 border border-arc-success/20 p-3 text-xs space-y-1">
          <p className="text-arc-success font-semibold">Rollback complete.</p>
          <p className="text-arc-text-3">
            Session <span className="font-mono text-arc-text-2">{result.modeState?.modeId ?? '—'}</span> restored
            to <span className="font-mono text-arc-text-2">{result.checkpoint?.id?.slice(0, 8) ?? '—'}…</span>
          </p>
          <button
            onClick={() => { setPhase('idle'); setResult(null); }}
            className="mt-1 text-[10px] text-arc-text-3 hover:text-arc-text-1 underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {phase === 'error' && (
        <div className="rounded bg-arc-danger/5 border border-arc-danger/20 p-3 text-xs space-y-1">
          <p className="text-arc-danger font-semibold">Rollback failed.</p>
          <p className="text-arc-text-3">{errorMsg}</p>
          <button
            onClick={() => { setPhase('idle'); setErrorMsg(null); }}
            className="mt-1 text-[10px] text-arc-text-3 hover:text-arc-text-1 underline"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
