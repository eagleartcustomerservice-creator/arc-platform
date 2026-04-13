'use client';

import { useState } from 'react';
import type { CheckpointSummary } from '../../../shared/lib/ptt';

// ─── Immutability badge ────────────────────────────────────────────────────────

const GRADE_COLORS: Record<string, string> = {
  lightweight:         'bg-gray-700 text-gray-400',
  medium:              'bg-blue-900/40 text-blue-400',
  high:                'bg-purple-900/40 text-purple-400',
  threshold_grade:     'bg-amber-900/40 text-amber-400',
  canonical_immutable: 'bg-red-900/40 text-red-400',
};

function GradeBadge({ grade }: { grade: string }) {
  const cls = GRADE_COLORS[grade] ?? 'bg-gray-700 text-gray-400';
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold ${cls}`}>
      {grade.replace('_', ' ')}
    </span>
  );
}

// ─── CheckpointBrowser ─────────────────────────────────────────────────────────

interface CheckpointBrowserProps {
  checkpoints: CheckpointSummary[];
  loading?: boolean;
  onRestore: (checkpointId: string) => void;
  restoringId?: string | null;
}

export function CheckpointBrowser({
  checkpoints,
  loading = false,
  onRestore,
  restoringId = null,
}: CheckpointBrowserProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);

  if (loading) {
    return <p className="text-sm text-arc-text-3">Loading checkpoints…</p>;
  }

  if (checkpoints.length === 0) {
    return <p className="text-sm text-arc-text-3">No checkpoints for this session.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
            <th className="pb-2 pr-3">ID</th>
            <th className="pb-2 pr-3">Timestamp</th>
            <th className="pb-2 pr-3">Mode</th>
            <th className="pb-2 pr-3">Grade</th>
            <th className="pb-2 pr-3">Hash</th>
            <th className="pb-2 pr-3">Reason</th>
            <th className="pb-2 text-right">Action</th>
          </tr>
        </thead>
        <tbody>
          {checkpoints.map((cp) => (
            <tr key={cp.id} className="border-b border-arc-border-1 last:border-b-0 hover:bg-arc-bg-3/20">
              <td className="py-2 pr-3 font-mono text-arc-text-3">{cp.id.slice(0, 8)}…</td>
              <td className="py-2 pr-3 text-arc-text-3 whitespace-nowrap">
                {new Date(cp.timestamp).toLocaleString()}
              </td>
              <td className="py-2 pr-3 font-mono text-arc-text-2 text-[10px]">
                {cp.modeId.replace('MODE_', 'M').replace('_', '·')}
              </td>
              <td className="py-2 pr-3">
                <GradeBadge grade={cp.immutability} />
              </td>
              <td className="py-2 pr-3 font-mono text-arc-text-3 text-[10px]">
                {cp.hash.slice(0, 10)}…
              </td>
              <td className="py-2 pr-3 text-arc-text-2 max-w-[180px] truncate">{cp.reason}</td>
              <td className="py-2 text-right">
                {confirmId === cp.id ? (
                  <span className="inline-flex items-center gap-1">
                    <button
                      onClick={() => { onRestore(cp.id); setConfirmId(null); }}
                      disabled={restoringId === cp.id}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold bg-arc-danger/10 text-arc-danger border border-arc-danger/30 hover:bg-arc-danger/20 disabled:opacity-50"
                    >
                      {restoringId === cp.id ? 'Restoring…' : 'Confirm'}
                    </button>
                    <button
                      onClick={() => setConfirmId(null)}
                      className="px-2 py-0.5 rounded text-[10px] text-arc-text-3 hover:text-arc-text-1"
                    >
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button
                    onClick={() => setConfirmId(cp.id)}
                    className="px-2 py-0.5 rounded text-[10px] font-semibold bg-arc-bg-3 text-arc-text-2 border border-arc-border-2 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-colors"
                  >
                    Restore
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
