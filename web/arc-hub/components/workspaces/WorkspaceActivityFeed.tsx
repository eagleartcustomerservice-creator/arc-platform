'use client';

import type { WorkspaceActivity } from '../../lib/workspaceTypes';

interface Props {
  activity: WorkspaceActivity[];
}

export function WorkspaceActivityFeed({ activity }: Props) {
  if (activity.length === 0) {
    return (
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 text-center">
        <p className="text-xs text-arc-text-3">No activity yet.</p>
      </div>
    );
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-xs font-semibold text-arc-text-2 uppercase tracking-wider mb-3">
        Activity
      </h3>
      <div className="space-y-3">
        {activity.map((a) => (
          <div key={a.activity_id} className="flex items-start gap-3">
            <div className="mt-1 w-1.5 h-1.5 rounded-full bg-arc-gold-1 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-arc-text-1">
                <span className="font-medium">{a.actor_name ?? 'Someone'}</span>{' '}
                <span className="text-arc-text-3">{formatAction(a.action)}</span>
              </p>
              <p className="text-[0.625rem] text-arc-text-3 mt-0.5">{timeSince(a.created_at)}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function formatAction(action: string): string {
  return action.replace(/_/g, ' ');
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
