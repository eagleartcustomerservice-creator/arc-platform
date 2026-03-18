'use client';

import type { WorkspaceAsset } from '../../lib/workspaceTypes';

interface Props {
  assets: WorkspaceAsset[];
}

export function WorkspaceAssetsGrid({ assets }: Props) {
  if (assets.length === 0) {
    return (
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-8 text-center">
        <p className="text-sm text-arc-text-3">No assets added yet.</p>
        <p className="text-xs text-arc-text-3 mt-1">Add master assets to this workspace to start collaborating.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-arc-text-2 uppercase tracking-wider">
        Assets ({assets.length})
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {assets.map((a) => (
          <div
            key={a.master_id}
            className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 flex items-start gap-3"
          >
            <div className="w-10 h-10 rounded bg-arc-bg-3 flex items-center justify-center shrink-0">
              <ImageIcon className="w-5 h-5 text-arc-text-3" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-arc-text-1 truncate">{a.title}</p>
              {a.creator_name && (
                <p className="text-xs text-arc-text-3 truncate">by {a.creator_name}</p>
              )}
              {a.note && (
                <p className="text-xs text-arc-text-3 mt-1 line-clamp-1 italic">{a.note}</p>
              )}
            </div>
            <span className={`text-[0.5625rem] px-2 py-0.5 rounded-full font-medium shrink-0 ${
              a.status === 'approved'
                ? 'bg-arc-success-dim text-arc-success'
                : a.status === 'removed'
                  ? 'bg-arc-danger-dim text-arc-danger'
                  : 'bg-arc-warning-dim text-arc-warning'
            }`}>
              {a.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ImageIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5a2.25 2.25 0 002.25-2.25V5.25a2.25 2.25 0 00-2.25-2.25H3.75a2.25 2.25 0 00-2.25 2.25v13.5a2.25 2.25 0 002.25 2.25z" />
    </svg>
  );
}
