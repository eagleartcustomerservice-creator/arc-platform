'use client';

import type { ForumThread } from '../../lib/forumTypes';
import { CATEGORY_LABELS, CATEGORY_COLORS } from '../../lib/forumTypes';

interface Props {
  thread: ForumThread;
  onVote: (value: 1 | -1) => void;
}

export function ThreadHeader({ thread, onVote }: Props) {
  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-6">
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <span className={`text-[0.625rem] px-2 py-0.5 rounded-full font-medium ${CATEGORY_COLORS[thread.category]}`}>
          {CATEGORY_LABELS[thread.category]}
        </span>
        {thread.is_question === 1 && (
          <span className={`text-[0.625rem] px-2 py-0.5 rounded font-medium ${
            thread.accepted_reply_id
              ? 'bg-arc-success-dim text-arc-success'
              : 'bg-arc-info-dim text-arc-info'
          }`}>
            {thread.accepted_reply_id ? 'Answered' : 'Question'}
          </span>
        )}
        {thread.pinned === 1 && (
          <span className="text-[0.625rem] px-2 py-0.5 rounded bg-arc-gold-dim text-arc-gold-1 font-medium">Pinned</span>
        )}
        {thread.locked === 1 && (
          <span className="text-[0.625rem] px-2 py-0.5 rounded bg-arc-warning-dim text-arc-warning font-medium">Locked</span>
        )}
      </div>

      <h1 className="text-lg font-semibold text-arc-text-1 mb-3">{thread.title}</h1>
      <p className="text-sm text-arc-text-2 whitespace-pre-wrap">{thread.body}</p>

      <div className="mt-4 pt-4 border-t border-arc-border-1 flex items-center gap-4">
        <div className="flex items-center gap-1">
          <button
            onClick={() => onVote(1)}
            className="p-1 rounded hover:bg-arc-bg-3 text-arc-text-3 hover:text-arc-success transition-colors"
            title="Upvote"
          >
            <ChevronUpIcon className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold text-arc-text-1 min-w-[2ch] text-center">{thread.vote_count}</span>
          <button
            onClick={() => onVote(-1)}
            className="p-1 rounded hover:bg-arc-bg-3 text-arc-text-3 hover:text-arc-danger transition-colors"
            title="Downvote"
          >
            <ChevronDownIcon className="w-4 h-4" />
          </button>
        </div>
        <span className="text-xs text-arc-text-3">by {thread.author_name ?? 'Anonymous'}</span>
        <span className="text-xs text-arc-text-3">{new Date(thread.created_at).toLocaleDateString()}</span>
        <span className="text-xs text-arc-text-3 ml-auto">{thread.reply_count} replies</span>
      </div>
    </div>
  );
}

function ChevronUpIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
    </svg>
  );
}

function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
    </svg>
  );
}
