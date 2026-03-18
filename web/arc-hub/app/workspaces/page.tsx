'use client';

import { useState } from 'react';
import { useWorkspaces } from '../../hooks/useWorkspaces';
import { WorkspaceCard } from '../../components/workspaces/WorkspaceCard';
import { CreateWorkspaceDialog } from '../../components/workspaces/CreateWorkspaceDialog';

export default function WorkspacesPage() {
  const { workspaces, isLoading, error, refresh, createWorkspace } = useWorkspaces();
  const [showCreate, setShowCreate] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Workspaces</h1>
          <p className="text-sm text-arc-text-3 mt-1">Collaborate on exhibitions, licensing deals, and collections.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refresh}
            disabled={isLoading}
            className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40 px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border"
          >
            {isLoading ? 'Loading...' : 'Refresh'}
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="text-xs font-medium px-3 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors"
          >
            + New Workspace
          </button>
        </div>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      {!isLoading && workspaces.length === 0 && (
        <div className="py-16 text-center">
          <EmptyIcon className="w-12 h-12 mx-auto text-arc-text-3 mb-4" />
          <p className="text-sm text-arc-text-2">No workspaces yet</p>
          <p className="text-xs text-arc-text-3 mt-1">Create your first workspace to start collaborating.</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {workspaces.map((ws) => (
          <WorkspaceCard key={ws.workspace_id} workspace={ws} />
        ))}
      </div>

      <CreateWorkspaceDialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreate={createWorkspace}
      />
    </div>
  );
}

function EmptyIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
    </svg>
  );
}
