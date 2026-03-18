'use client';

import { useParams } from 'next/navigation';
import { useWorkspaceDetail } from '../../../hooks/useWorkspaceDetail';
import { WorkspaceHeader } from '../../../components/workspaces/WorkspaceHeader';
import { WorkspaceMembersPanel } from '../../../components/workspaces/WorkspaceMembersPanel';
import { WorkspaceAssetsGrid } from '../../../components/workspaces/WorkspaceAssetsGrid';
import { WorkspaceActivityFeed } from '../../../components/workspaces/WorkspaceActivityFeed';

export default function WorkspaceDetailPage() {
  const params = useParams();
  const workspaceId = params.id as string;
  const { detail, isLoading, error } = useWorkspaceDetail(workspaceId);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-arc-text-3">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-arc-danger">{error}</p>
        <a href="/workspaces" className="text-xs text-arc-gold-1 hover:underline mt-2 inline-block">Back to Workspaces</a>
      </div>
    );
  }

  if (!detail) return null;

  return (
    <div className="space-y-6">
      <a href="/workspaces" className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">
        &larr; Back to Workspaces
      </a>

      <WorkspaceHeader workspace={detail.workspace} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <WorkspaceAssetsGrid assets={detail.assets} />
        </div>
        <div className="space-y-6">
          <WorkspaceMembersPanel members={detail.members} />
          <WorkspaceActivityFeed activity={detail.activity} />
        </div>
      </div>
    </div>
  );
}
