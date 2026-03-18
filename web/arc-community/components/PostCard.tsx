'use client';

import type { ForumThread, ForumCategory } from '../lib/types';
import { CATEGORY_LABELS, CATEGORY_COLORS, CATEGORY_DOT_COLORS } from '../lib/types';

function timeSince(dateStr: string): string {
  const s = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function PostCard({ thread }: { thread: ForumThread }) {
  return (
    <a
      href={`/thread/${thread.thread_id}`}
      className="block rounded-xl border border-arc-border-1 bg-arc-bg-1 hover:border-arc-border-2 transition-all group"
    >
      <div className="flex">
        {/* Vote column */}
        <div className="flex flex-col items-center py-3 px-3 bg-arc-bg-2/50 rounded-l-xl gap-1">
          <button className="p-0.5 text-arc-text-3 hover:text-arc-gold-1 transition-colors" onClick={(e) => e.preventDefault()}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
            </svg>
          </button>
          <span className="text-sm font-bold text-arc-text-1">{thread.vote_count}</span>
          <button className="p-0.5 text-arc-text-3 hover:text-arc-danger transition-colors" onClick={(e) => e.preventDefault()}>
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0 p-3 pl-3">
          {/* Meta line */}
          <div className="flex items-center gap-2 text-[0.6875rem] text-arc-text-3 mb-1.5 flex-wrap">
            <span
              role="link"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.location.href = `/c/${thread.category}`; }}
              className="flex items-center gap-1.5 font-semibold text-arc-text-2 hover:text-arc-gold-1 transition-colors cursor-pointer"
            >
              <span className={`w-2 h-2 rounded-full ${CATEGORY_DOT_COLORS[thread.category]}`} />
              {CATEGORY_LABELS[thread.category]}
            </span>
            <span>&middot;</span>
            <span>Posted by {thread.author_name ?? 'Anonymous'}</span>
            <span>&middot;</span>
            <span>{timeSince(thread.created_at)}</span>
            {thread.pinned === 1 && (
              <span className="px-1.5 py-0.5 rounded bg-arc-gold-dim text-arc-gold-1 font-medium text-[0.5625rem]">Pinned</span>
            )}
            {thread.is_question === 1 && (
              <span className={`px-1.5 py-0.5 rounded font-medium text-[0.5625rem] ${
                thread.accepted_reply_id ? 'bg-emerald-500/10 text-emerald-400' : 'bg-sky-500/10 text-sky-400'
              }`}>
                {thread.accepted_reply_id ? 'Answered' : 'Question'}
              </span>
            )}
          </div>

          {/* Title */}
          <h3 className="text-[0.9375rem] font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors leading-snug">
            {thread.title}
          </h3>

          {/* Body preview */}
          <p className="text-[0.8125rem] text-arc-text-3 line-clamp-2 mt-1 leading-relaxed">
            {thread.body}
          </p>

          {/* Actions */}
          <div className="flex items-center gap-4 mt-2.5 text-[0.75rem] text-arc-text-3">
            <span className="flex items-center gap-1.5 hover:text-arc-text-1 transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
              </svg>
              {thread.reply_count} {thread.reply_count === 1 ? 'reply' : 'replies'}
            </span>
            {thread.locked === 1 && (
              <span className="flex items-center gap-1 text-arc-warning">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z" />
                </svg>
                Locked
              </span>
            )}
          </div>
        </div>
      </div>
    </a>
  );
}
