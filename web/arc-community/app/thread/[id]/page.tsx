'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useThread } from '../../../hooks/useThread';
import { CATEGORY_LABELS, CATEGORY_DOT_COLORS } from '../../../lib/types';
import type { ForumReply } from '../../../lib/types';

function timeSince(dateStr: string): string {
  const s = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function ThreadPage() {
  const { id } = useParams<{ id: string }>();
  const { thread, replies, isLoading, postReply, vote } = useThread(id);
  const [replyBody, setReplyBody] = useState('');
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleReply(parentId?: string) {
    if (!replyBody.trim() || submitting) return;
    setSubmitting(true);
    const ok = await postReply(replyBody.trim(), parentId);
    setSubmitting(false);
    if (ok) {
      setReplyBody('');
      setReplyingTo(null);
    }
  }

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="h-6 w-32 bg-arc-bg-3 rounded animate-pulse" />
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-6 space-y-3 animate-pulse">
          <div className="h-3 bg-arc-bg-3 rounded w-1/3" />
          <div className="h-6 bg-arc-bg-3 rounded w-3/4" />
          <div className="h-20 bg-arc-bg-3 rounded w-full" />
        </div>
        {[1, 2, 3].map((i) => (
          <div key={i} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 animate-pulse">
            <div className="h-3 bg-arc-bg-3 rounded w-1/4 mb-2" />
            <div className="h-12 bg-arc-bg-3 rounded w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (!thread) {
    return (
      <div className="max-w-2xl mx-auto text-center py-20">
        <h2 className="text-lg font-semibold text-arc-text-1 mb-2">Thread not found</h2>
        <p className="text-sm text-arc-text-3 mb-4">This discussion may have been removed.</p>
        <a href="/" className="text-sm text-arc-gold-1 hover:underline">Back to home</a>
      </div>
    );
  }

  // Build nested replies
  const topLevel = replies.filter((r) => !r.parent_reply_id);
  const childrenOf = (parentId: string) => replies.filter((r) => r.parent_reply_id === parentId);

  function ReplyCard({ reply, depth = 0 }: { reply: ForumReply; depth?: number }) {
    const children = childrenOf(reply.reply_id);
    const isAccepted = reply.is_accepted_answer === 1;
    return (
      <div className={depth > 0 ? 'ml-6 border-l-2 border-arc-border-1 pl-4' : ''}>
        <div className={`rounded-xl border bg-arc-bg-1 p-4 ${isAccepted ? 'border-emerald-500/40' : 'border-arc-border-1'}`}>
          {isAccepted && (
            <div className="flex items-center gap-1.5 mb-2 text-emerald-400 text-xs font-medium">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              Accepted Answer
            </div>
          )}
          {/* Author line */}
          <div className="flex items-center gap-2 text-[0.6875rem] text-arc-text-3 mb-2">
            <span className="font-semibold text-arc-text-2">{reply.author_name ?? 'Anonymous'}</span>
            <span>&middot;</span>
            <span>{timeSince(reply.created_at)}</span>
          </div>
          {/* Body */}
          <p className="text-[0.875rem] text-arc-text-1 leading-relaxed whitespace-pre-wrap">{reply.body}</p>
          {/* Actions */}
          <div className="flex items-center gap-4 mt-3 text-[0.75rem] text-arc-text-3">
            <button
              onClick={() => vote(undefined, reply.reply_id, 1)}
              className="flex items-center gap-1 hover:text-arc-gold-1 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
              </svg>
              {reply.vote_count}
            </button>
            <button
              onClick={() => setReplyingTo(replyingTo === reply.reply_id ? null : reply.reply_id)}
              className="hover:text-arc-text-1 transition-colors"
            >
              Reply
            </button>
          </div>
          {/* Inline reply box */}
          {replyingTo === reply.reply_id && (
            <div className="mt-3 flex gap-2">
              <input
                type="text"
                placeholder="Write a reply..."
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleReply(reply.reply_id); }}
                className="flex-1 px-3 py-1.5 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
              />
              <button
                onClick={() => handleReply(reply.reply_id)}
                disabled={!replyBody.trim() || submitting}
                className="px-3 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 disabled:opacity-40 transition-colors"
              >
                {submitting ? '...' : 'Reply'}
              </button>
            </div>
          )}
        </div>
        {/* Nested replies */}
        {children.length > 0 && (
          <div className="mt-2 space-y-2">
            {children.map((child) => (
              <ReplyCard key={child.reply_id} reply={child} depth={depth + 1} />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-arc-text-3">
        <a href="/" className="hover:text-arc-text-1 transition-colors">Home</a>
        <span>/</span>
        <a href={`/c/${thread.category}`} className="hover:text-arc-gold-1 transition-colors flex items-center gap-1">
          <span className={`w-1.5 h-1.5 rounded-full ${CATEGORY_DOT_COLORS[thread.category]}`} />
          {CATEGORY_LABELS[thread.category]}
        </a>
      </div>

      {/* Thread */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
        <div className="flex">
          {/* Vote column */}
          <div className="flex flex-col items-center py-4 px-3 bg-arc-bg-2/50 gap-1">
            <button onClick={() => vote(thread.thread_id, undefined, 1)} className="p-1 text-arc-text-3 hover:text-arc-gold-1 transition-colors">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
              </svg>
            </button>
            <span className="text-base font-bold text-arc-text-1">{thread.vote_count}</span>
            <button onClick={() => vote(thread.thread_id, undefined, -1)} className="p-1 text-arc-text-3 hover:text-arc-danger transition-colors">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
              </svg>
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 p-4">
            {/* Meta */}
            <div className="flex items-center gap-2 text-[0.6875rem] text-arc-text-3 mb-2 flex-wrap">
              <span className="font-semibold text-arc-text-2">{thread.author_name ?? 'Anonymous'}</span>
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
              {thread.locked === 1 && (
                <span className="px-1.5 py-0.5 rounded bg-arc-danger/10 text-arc-danger font-medium text-[0.5625rem]">Locked</span>
              )}
            </div>

            {/* Title */}
            <h1 className="text-lg font-bold text-arc-text-1 leading-snug mb-3">{thread.title}</h1>

            {/* Body */}
            <div className="text-[0.875rem] text-arc-text-2 leading-relaxed whitespace-pre-wrap">{thread.body}</div>

            {/* Footer stats */}
            <div className="flex items-center gap-4 mt-4 pt-3 border-t border-arc-border-1 text-[0.75rem] text-arc-text-3">
              <span>{replies.length} {replies.length === 1 ? 'reply' : 'replies'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Reply composer (top-level) */}
      {thread.locked !== 1 && (
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <textarea
            placeholder="What are your thoughts?"
            value={replyingTo ? '' : replyBody}
            onChange={(e) => { setReplyingTo(null); setReplyBody(e.target.value); }}
            rows={3}
            className="w-full px-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none resize-none"
          />
          <div className="flex justify-end mt-2">
            <button
              onClick={() => handleReply()}
              disabled={!replyBody.trim() || submitting || !!replyingTo}
              className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {submitting ? 'Posting...' : 'Comment'}
            </button>
          </div>
        </div>
      )}

      {/* Replies */}
      <div className="space-y-3">
        {topLevel.map((reply) => (
          <ReplyCard key={reply.reply_id} reply={reply} />
        ))}
      </div>
    </div>
  );
}
