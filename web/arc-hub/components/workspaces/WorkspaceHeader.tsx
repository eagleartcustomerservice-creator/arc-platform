'use client';

import type { Workspace } from '../../lib/workspaceTypes';
import { TYPE_LABELS, TYPE_COLORS } from '../../lib/workspaceTypes';

export function WorkspaceHeader({ workspace }: { workspace: Workspace }) {
  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-xl font-semibold text-arc-text-1 truncate">{workspace.title}</h1>
            <span className={`text-[0.625rem] px-2 py-0.5 rounded-full font-medium shrink-0 ${TYPE_COLORS[workspace.workspace_type]}`}>
              {TYPE_LABELS[workspace.workspace_type]}
            </span>
          </div>
          {workspace.description && (
            <p className="text-sm text-arc-text-3">{workspace.description}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-[0.625rem] px-2.5 py-1 rounded-full font-medium ${
            workspace.status === 'active'
              ? 'bg-arc-success-dim text-arc-success'
              : 'bg-arc-bg-3 text-arc-text-3'
          }`}>
            {workspace.status}
          </span>
        </div>
      </div>
      <div className="mt-4 pt-4 border-t border-arc-border-1 flex items-center gap-6 text-xs text-arc-text-3">
        <span>Created {new Date(workspace.created_at).toLocaleDateString()}</span>
        <span>Updated {new Date(workspace.updated_at).toLocaleDateString()}</span>
      </div>
    </div>
  );
}
