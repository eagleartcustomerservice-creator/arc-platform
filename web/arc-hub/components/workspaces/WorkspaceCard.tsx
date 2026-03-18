'use client';

import type { Workspace } from '../../lib/workspaceTypes';
import { TYPE_LABELS, TYPE_COLORS } from '../../lib/workspaceTypes';

export function WorkspaceCard({ workspace }: { workspace: Workspace }) {
  const age = timeSince(workspace.created_at);

  return (
    <a
      href={`/workspaces/${workspace.workspace_id}`}
      className="block rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-gold-border transition-all duration-[var(--arc-transition-fast)] group"
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate">
          {workspace.title}
        </h3>
        <span className={`text-[0.625rem] px-2 py-0.5 rounded-full font-medium shrink-0 ${TYPE_COLORS[workspace.workspace_type]}`}>
          {TYPE_LABELS[workspace.workspace_type]}
        </span>
      </div>

      {workspace.description && (
        <p className="text-xs text-arc-text-3 line-clamp-2 mb-3">{workspace.description}</p>
      )}

      <div className="flex items-center gap-4 text-[0.6875rem] text-arc-text-3">
        <span className="flex items-center gap-1">
          <MembersIcon className="w-3.5 h-3.5" />
          {workspace.member_count ?? 0} members
        </span>
        <span className="flex items-center gap-1">
          <AssetsIcon className="w-3.5 h-3.5" />
          {workspace.asset_count ?? 0} assets
        </span>
        <span className="ml-auto">{age}</span>
      </div>
    </a>
  );
}

function timeSince(dateStr: string): string {
  const s = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function MembersIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
    </svg>
  );
}

function AssetsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5a2.25 2.25 0 002.25-2.25V5.25a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v13.5a2.25 2.25 0 002.25 2.25z" />
    </svg>
  );
}
