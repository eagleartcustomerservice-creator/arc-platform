'use client';

import type { ForumThread } from '../../lib/forumTypes';
import { CATEGORY_LABELS, CATEGORY_COLORS } from '../../lib/forumTypes';

export function ThreadCard({ thread }: { thread: ForumThread }) {
  const age = timeSince(thread.created_at);

  return (
    <a
      href={`/forums/${thread.thread_id}`}
      className="block rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-gold-border transition-all duration-[var(--arc-transition-fast)] group"
    >
      <div className="flex items-start gap-3">
        {/* Vote count */}
        <div className="flex flex-col items-center gap-0.5 pt-0.5 shrink-0 w-10">
          <span className="text-sm font-semibold text-arc-text-1">{thread.vote_count}</span>
          <span className="text-[0.5625rem] text-arc-text-3">votes</span>
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            {thread.pinned === 1 && (
              <span className="text-[0.5625rem] px-1.5 py-0.5 rounded bg-arc-gold-dim text-arc-gold-1 font-medium">Pinned</span>
            )}
            {thread.is_question === 1 && (
              <span className={`text-[0.5625rem] px-1.5 py-0.5 rounded font-medium ${
                thread.accepted_reply_id
                  ? 'bg-arc-success-dim text-arc-success'
                  : 'bg-arc-info-dim text-arc-info'
              }`}>
                {thread.accepted_reply_id ? 'Answered' : 'Question'}
              </span>
            )}
            <span className={`text-[0.5625rem] px-1.5 py-0.5 rounded-full font-medium ${CATEGORY_COLORS[thread.category]}`}>
              {CATEGORY_LABELS[thread.category]}
            </span>
          </div>

          <h3 className="text-sm font-medium text-arc-text-1 group-hover:text-arc-gold-1 transition-colors line-clamp-1">
            {thread.title}
          </h3>
          <p className="text-xs text-arc-text-3 line-clamp-1 mt-0.5">{thread.body}</p>

          <div className="flex items-center gap-4 mt-2 text-[0.6875rem] text-arc-text-3">
            <span>{thread.author_name ?? 'Anonymous'}</span>
            <span className="flex items-center gap-1">
              <ReplyIcon className="w-3 h-3" />
              {thread.reply_count}
            </span>
            {thread.locked === 1 && <span className="text-arc-warning">Locked</span>}
            <span className="ml-auto">{age}</span>
          </div>
        </div>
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

function ReplyIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
    </svg>
  );
}
