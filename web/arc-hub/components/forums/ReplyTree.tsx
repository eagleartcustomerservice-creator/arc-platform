'use client';

import type { ForumReply } from '../../lib/forumTypes';
import { VoteButton } from './VoteButton';

interface Props {
  replies: ForumReply[];
  threadAuthorId: string;
  onVote: (threadId: string | null, replyId: string, value: 1 | -1) => void;
  onAccept?: (replyId: string) => void;
}

export function ReplyTree({ replies, threadAuthorId, onVote, onAccept }: Props) {
  const topLevel = replies.filter((r) => !r.parent_reply_id);
  const childMap = replies.reduce<Record<string, ForumReply[]>>((acc, r) => {
    if (r.parent_reply_id) (acc[r.parent_reply_id] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="space-y-3">
      {topLevel.map((reply) => (
        <ReplyNode
          key={reply.reply_id}
          reply={reply}
          children={childMap[reply.reply_id] ?? []}
          threadAuthorId={threadAuthorId}
          onVote={onVote}
          onAccept={onAccept}
          depth={0}
        />
      ))}
    </div>
  );
}

function ReplyNode({
  reply,
  children,
  threadAuthorId,
  onVote,
  onAccept,
  depth,
}: {
  reply: ForumReply;
  children: ForumReply[];
  threadAuthorId: string;
  onVote: (threadId: string | null, replyId: string, value: 1 | -1) => void;
  onAccept?: (replyId: string) => void;
  depth: number;
}) {
  return (
    <div className={depth > 0 ? 'ml-6 pl-4 border-l border-arc-border-1' : ''}>
      <div className={`rounded-[var(--arc-radius-card)] border bg-arc-bg-1 p-4 ${
        reply.is_accepted_answer ? 'border-arc-success' : 'border-arc-border-1'
      }`}>
        {reply.is_accepted_answer === 1 && (
          <div className="flex items-center gap-1.5 mb-2">
            <CheckIcon className="w-4 h-4 text-arc-success" />
            <span className="text-xs font-medium text-arc-success">Accepted Answer</span>
          </div>
        )}
        <p className="text-sm text-arc-text-2 whitespace-pre-wrap">{reply.body}</p>
        <div className="mt-3 flex items-center gap-3">
          <VoteButton
            count={reply.vote_count}
            onVote={(v) => onVote(null, reply.reply_id, v)}
          />
          <span className="text-xs text-arc-text-3">{reply.author_name ?? 'Anonymous'}</span>
          <span className="text-xs text-arc-text-3">{timeSince(reply.created_at)}</span>
          {onAccept && !reply.is_accepted_answer && (
            <button
              onClick={() => onAccept(reply.reply_id)}
              className="ml-auto text-[0.625rem] text-arc-text-3 hover:text-arc-success transition-colors"
              title="Accept as answer"
            >
              Accept
            </button>
          )}
        </div>
      </div>
      {children.map((child) => (
        <ReplyNode
          key={child.reply_id}
          reply={child}
          children={[]}
          threadAuthorId={threadAuthorId}
          onVote={onVote}
          onAccept={onAccept}
          depth={depth + 1}
        />
      ))}
    </div>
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

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}
