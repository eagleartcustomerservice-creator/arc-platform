'use client';

import { useParams } from 'next/navigation';
import { useForumThread } from '../../../hooks/useForumThread';
import { ThreadHeader } from '../../../components/forums/ThreadHeader';
import { ReplyTree } from '../../../components/forums/ReplyTree';
import { ReplyComposer } from '../../../components/forums/ReplyComposer';

export default function ThreadDetailPage() {
  const params = useParams();
  const threadId = params.id as string;
  const { detail, isLoading, error, postReply, vote, acceptAnswer } = useForumThread(threadId);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-arc-text-3">Loading thread...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-arc-danger">{error}</p>
        <a href="/forums" className="text-xs text-arc-gold-1 hover:underline mt-2 inline-block">Back to Forums</a>
      </div>
    );
  }

  if (!detail) return null;

  const { thread, replies } = detail;

  return (
    <div className="space-y-6">
      <a href="/forums" className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">
        &larr; Back to Forums
      </a>

      <ThreadHeader
        thread={thread}
        onVote={(v) => vote(thread.thread_id, null, v)}
      />

      {replies.length > 0 && (
        <div>
          <h2 className="text-xs font-semibold text-arc-text-2 uppercase tracking-wider mb-3">
            Replies ({replies.length})
          </h2>
          <ReplyTree
            replies={replies}
            threadAuthorId={thread.author_person_id}
            onVote={vote}
            onAccept={thread.is_question ? acceptAnswer : undefined}
          />
        </div>
      )}

      {thread.locked !== 1 && (
        <ReplyComposer onSubmit={postReply} />
      )}

      {thread.locked === 1 && (
        <div className="py-4 text-center">
          <p className="text-xs text-arc-warning">This thread is locked. No new replies.</p>
        </div>
      )}
    </div>
  );
}
