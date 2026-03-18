'use client';

import type { WorkspaceMember } from '../../lib/workspaceTypes';
import { ROLE_LABELS } from '../../lib/workspaceTypes';

interface Props {
  members: WorkspaceMember[];
}

export function WorkspaceMembersPanel({ members }: Props) {
  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-xs font-semibold text-arc-text-2 uppercase tracking-wider mb-3">
        Members ({members.length})
      </h3>
      <div className="space-y-2">
        {members.map((m) => (
          <div key={m.person_id} className="flex items-center gap-3 py-1.5">
            <div className="w-7 h-7 rounded-full bg-arc-bg-3 flex items-center justify-center text-[0.625rem] font-semibold text-arc-text-2 shrink-0">
              {(m.full_name ?? '?')[0].toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-arc-text-1 truncate">{m.full_name ?? 'Unknown'}</p>
            </div>
            <span className={`text-[0.5625rem] px-2 py-0.5 rounded-full font-medium ${
              m.role === 'owner'
                ? 'bg-arc-gold-dim text-arc-gold-1'
                : m.role === 'editor'
                  ? 'bg-arc-info-dim text-arc-info'
                  : 'bg-arc-bg-3 text-arc-text-3'
            }`}>
              {ROLE_LABELS[m.role]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
