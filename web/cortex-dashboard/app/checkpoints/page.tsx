'use client';

import { useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import { usePolling } from '../../hooks/usePolling';
import { CheckpointBrowser } from '../../components/checkpoint/CheckpointBrowser';
import { RollbackPanel } from '../../components/checkpoint/RollbackPanel';
import type {
  CheckpointSummary,
  GetCheckpointsResponse,
  RollbackResponse,
} from '../../../shared/lib/ptt';

/** Default session ID until full session management is wired. */
const DEFAULT_SESSION_ID = 'sess-default';

export default function CheckpointsPage() {
  const [sessionId] = useState(DEFAULT_SESSION_ID);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<CheckpointSummary | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const { data, loading, refresh } = usePolling<CheckpointSummary[]>(async () => {
    const res = await request<GetCheckpointsResponse>(
      `/api/checkpoints?sessionId=${encodeURIComponent(sessionId)}`,
      { unwrapData: false },
    );
    return res.checkpoints;
  }, 10_000);

  const handleRestore = async (checkpointId: string) => {
    setRestoringId(checkpointId);
    try {
      await request(`/api/checkpoints/${checkpointId}/restore`, {
        method: 'POST',
        unwrapData: false,
      });
      refresh();
      setSelectedCheckpoint(null);
    } finally {
      setRestoringId(null);
    }
  };

  const handleRollbackComplete = (_res: RollbackResponse) => {
    refresh();
    setSelectedCheckpoint(null);
  };

  return (
    <div className="space-y-8">
      {/* ── Header ────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1 font-display">Checkpoints</h1>
          <p className="mt-1 text-sm text-arc-text-3">
            Signed, grade-stratified runtime snapshots for rollback and audit
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-arc-text-3">
            Session: {sessionId.slice(0, 12)}…
          </span>
          <button
            onClick={refresh}
            className="px-3 py-1.5 rounded-[var(--arc-radius-button)] text-xs font-semibold bg-arc-bg-3 text-arc-text-2 border border-arc-border-2 hover:text-arc-text-1 transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* ── Two-column layout: browser + rollback panel ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Checkpoint list — takes 2/3 width on lg */}
        <div className="lg:col-span-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3">
              Checkpoint History
            </h2>
            {data && (
              <span className="text-xs text-arc-text-3">{data.length} checkpoint{data.length !== 1 ? 's' : ''}</span>
            )}
          </div>
          <CheckpointBrowser
            checkpoints={data ?? []}
            loading={loading}
            onRestore={handleRestore}
            restoringId={restoringId}
          />
        </div>

        {/* Rollback panel — 1/3 width on lg */}
        <div>
          <RollbackPanel
            sessionId={sessionId}
            previewCheckpoint={selectedCheckpoint}
            onRollbackComplete={handleRollbackComplete}
          />

          {/* Grade legend */}
          <div className="mt-4 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <h3 className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-2">
              Immutability Grades
            </h3>
            <dl className="space-y-1 text-[10px]">
              {[
                ['lightweight', 'Transient snapshot'],
                ['medium', 'Mode transition record'],
                ['high', 'Critical state boundary'],
                ['threshold_grade', 'Pre-threshold checkpoint'],
                ['canonical_immutable', 'Signed Planck handoff record'],
              ].map(([grade, desc]) => (
                <div key={grade} className="flex gap-2">
                  <dt className="font-mono text-arc-text-3 w-28 shrink-0">{grade}</dt>
                  <dd className="text-arc-text-2">{desc}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
